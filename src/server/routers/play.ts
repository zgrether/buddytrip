import { TRPCError } from "@trpc/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { MAX_STROKES } from "@/lib/handicap";
import { RELOCK_BLOCKED_MATCHES } from "@/lib/gameLifecycle";
import {
  gameResult,
  matchStates,
  PLAYABLE_GAME_TYPES,
  type GameMatch,
  type GamePlayer,
  type PlayedGame,
  type Placement,
} from "@/lib/playedGame";
import { ENTRY_MODES, HOLE_RESULTS, SKIN_RESULTS, type PersonMark } from "@/lib/storedNames";
import { FINISH_REFUSAL_WORD, GAME_REFUSAL_WORD, NO_ACCESS_WORD, SCORE_REFUSAL_WORD } from "@/lib/vocabulary";
import { accessTo, requireAccess } from "../access";
import { answerOrThrow, changedOrThrow, doneOrThrow } from "../lib/dbRefusal";
import { maybeRowOrThrow, rowOrThrow, rowsOrThrow } from "../lib/rowOrThrow";
import { authedProcedure, router } from "../trpc";

/**
 * Playing one game (P1-24): stroke play, match play, skins and the generic games, in a crew or in none.
 *
 * It replaces v1's `games`, `matches`, `scores`, `playGroups`, `matchOutcomes` and `skinsOutcomes`, which stay
 * until the trip and cup screens that call them are rebuilt (Phases 5 and 6). The rules are the database's: who
 * may score, what holds once there are scores, and the three saves that are all or nothing (migration 003).
 */

const game = z.object({ gameId: z.uuid() });
const label = z.string().min(1).max(16); // "1" to "18", or a sheet's own round
/** Wide enough for any card game, zero and negatives included, and still a guard against a slipped finger. */
const points = z.number().int().min(-99_999).max(99_999);
const hole = z.number().int().min(1).max(18);
const strokes = z.number().int().min(0).max(MAX_STROKES).nullish().transform((n) => n || null); // 0 is none
const text = (max: number) => z.string().trim().min(1).max(max).nullish();
const id = z.uuid().nullish();

/** Every part is optional; a list is the whole list, each row with its own id, new ones included. */
const setup = z.object({
  name: text(80),
  entryMode: z.enum(ENTRY_MODES),
  config: z.record(z.string(), z.unknown()),
  modifiers: z.record(z.string(), z.record(z.string(), z.unknown())),
  courseId: id,
  backCourseId: id,
  scorecardSchema: z.record(z.string(), z.unknown()).nullable(),
  rulesForToday: text(2000),
  teeTime: text(40),
  groups: z.array(z.object({ id: z.uuid(), name: text(80), teeTime: text(40), strokes })).max(100),
  /** Someone in the crew (`personId`), or a name typed for this game. */
  players: z
    .array(
      z
        .object({ id: z.uuid(), personId: id, name: text(80), groupId: id, strokes, seat: z.number().int().min(0).max(999).nullish(), isMe: z.boolean().optional() })
        .refine((p) => !p.personId !== !p.name, "a player is a person or a typed name")
        .refine((p) => !p.isMe || !!p.name, "a person already has a login"),
    )
    .max(200),
  matches: z
    .array(
      z
        .object({ id: z.uuid(), number: z.number().int().min(1).max(999).nullish(), order: z.number().int().min(0).max(999).default(0), aPlayerId: id, aGroupId: id, bPlayerId: id, bGroupId: id })
        .refine((m) => !(m.aPlayerId && m.aGroupId) && !(m.bPlayerId && m.bGroupId), "a side is a player or a group"),
    )
    .max(100),
  scoring: z.boolean(),
}).partial();
type Setup = z.infer<typeof setup>;

/** `isMe` marks the signed-in person's own name in a game with no crew, where no person row can say so. */
const setupFor = (login: string, { players, ...rest }: Setup) => ({
  ...rest,
  ...(players && { players: players.map(({ isMe, ...p }) => ({ ...p, accountId: isMe ? login : null })) }),
});

const cell = game.extend({ playerId: z.uuid().optional(), groupId: z.uuid().optional(), label })
  .refine((c) => !c.playerId !== !c.groupId, "a score is a player's or a group's");
const matchHole = game.extend({ matchId: z.uuid(), hole });
const skin = game.extend({ groupId: z.uuid(), hole });

export const playRouter = router({
  /** The whole game, and which player in it is me. */
  get: authedProcedure.input(game).query(async ({ ctx, input }) => {
    const access = await requireAccess(ctx, "game", input.gameId, "see");
    const row = await readGame(ctx.supabase, input.gameId);
    return { ...toGame(row), version: row.setup_version, startedAt: row.started_at, finishedAt: row.finished_at, results: row.results, meId: meIn(row, ctx.user.id), access };
  }),

  /**
   * Start a game, set up and open for scoring. The caller makes the game's id, so a retry after a lost answer
   * finds the game it already made. If the setup is refused, no half-made game is left behind.
   */
  start: authedProcedure
    .input(game.extend({ crewId: id, tripId: id, gameTypeId: z.enum(PLAYABLE_GAME_TYPES), setup }))
    .mutation(async ({ ctx, input }) => {
      const { supabase } = ctx;
      const home = input.crewId ? { crew_id: input.crewId, trip_id: input.tripId ?? null } : { owner_account_id: ctx.user.id };
      const made = await supabase.from("games").insert({ id: input.gameId, ...home, game_type_id: input.gameTypeId, name: input.setup.name ?? null });
      if (made.error?.code === "23505") {
        await requireAccess(ctx, "game", input.gameId, "manage");
        const known = await stateOf(supabase, input.gameId);
        if (known.scoring_enabled) return { id: input.gameId, version: known.setup_version };
      } else doneOrThrow(made, "game");
      try {
        const { setup_version } = await stateOf(supabase, input.gameId);
        return { id: input.gameId, version: await saveSetup(ctx, input.gameId, setup_version, { ...input.setup, scoring: true }) };
      } catch (e) {
        const { error } = await supabase.rpc("delete_game", { p_game_id: input.gameId });
        if (error) console.error("[play.start] a game was left without its setup:", error.message);
        throw e;
      }
    }),

  /** Refused if someone saved since `version` was read. */
  saveSetup: authedProcedure
    .input(game.extend({ version: z.number().int(), setup }))
    .mutation(async ({ ctx, input }) => ({ version: await saveSetup(ctx, input.gameId, input.version, input.setup) })),

  setScore: authedProcedure.input(cell.safeExtend({ value: points })).mutation(async ({ ctx, input }) => {
    const { error } = await ctx.supabase.from("score_entries").upsert(
      { game_id: input.gameId, player_id: input.playerId ?? null, play_group_id: input.groupId ?? null, unit_label: input.label, value: input.value },
      { onConflict: input.playerId ? "game_id,player_id,unit_label" : "game_id,play_group_id,unit_label" },
    );
    await scoreSaved(ctx, input.gameId, error);
  }),
  clearScore: authedProcedure.input(cell).mutation(async ({ ctx, input }) => {
    const mine = { game_id: input.gameId, unit_label: input.label, ...(input.playerId ? { player_id: input.playerId } : { play_group_id: input.groupId! }) };
    await clear(ctx, "score_entries", input.gameId, mine);
  }),

  /** Who won a hole of a match, when the game keeps winners and not scores. */
  setHole: authedProcedure.input(matchHole.extend({ result: z.enum(HOLE_RESULTS) })).mutation(async ({ ctx, input }) => {
    const { error } = await ctx.supabase.from("match_hole_outcomes").upsert(
      { game_id: input.gameId, match_id: input.matchId, hole_number: input.hole, result: input.result },
      { onConflict: "match_id,hole_number" },
    );
    await scoreSaved(ctx, input.gameId, error);
  }),
  clearHole: authedProcedure.input(matchHole).mutation(async ({ ctx, input }) => {
    await clear(ctx, "match_hole_outcomes", input.gameId, { game_id: input.gameId, match_id: input.matchId, hole_number: input.hole });
  }),

  setSkin: authedProcedure
    .input(
      skin.extend({ result: z.enum(SKIN_RESULTS), winnerId: z.uuid().nullish() })
        .refine((s) => (s.result === "won") === !!s.winnerId, "a won hole names its winner, a tied one nobody"),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.winnerId) {
        const winner = maybeRowOrThrow(
          await ctx.supabase.from("game_players").select("play_group_id").eq("game_id", input.gameId).eq("id", input.winnerId).maybeSingle(),
          "player",
        );
        if (winner?.play_group_id !== input.groupId) throw new TRPCError({ code: "BAD_REQUEST", message: SCORE_REFUSAL_WORD.notInGroup });
      }
      const { error } = await ctx.supabase.from("skins_hole_outcomes").upsert(
        { game_id: input.gameId, grouping_id: input.groupId, hole_number: input.hole, result: input.result, winner_player_id: input.winnerId ?? null },
        { onConflict: "grouping_id,hole_number" },
      );
      await scoreSaved(ctx, input.gameId, error);
    }),
  clearSkin: authedProcedure.input(skin).mutation(async ({ ctx, input }) => {
    await clear(ctx, "skins_hole_outcomes", input.gameId, { game_id: input.gameId, grouping_id: input.groupId, hole_number: input.hole });
  }),

  /** Finish it, or finish a correction. A generic game takes its finishing order; the rest are worked out here. */
  finish: authedProcedure
    .input(game.extend({ placements: z.array(z.object({ playerId: z.uuid(), position: z.number().int().min(1).max(200) })).max(200).optional() }))
    .mutation(async ({ ctx, input }) => {
      await requireAccess(ctx, "game", input.gameId, "manage");
      for (let tries = 1; ; tries++) {
        // The key is read before the scores: one that lands between the two makes the key old, never the results.
        const key: string = answerOrThrow(await ctx.supabase.rpc("game_scores_key", { p_game_id: input.gameId }), "game's scores");
        const row = await readGame(ctx.supabase, input.gameId);
        const { results, matches } = resultOf(toGame(row), input.placements);
        const saved = await ctx.supabase.rpc("finish_game", {
          p_game_id: input.gameId, p_version: row.setup_version, p_scores_key: key, p_results: results, p_matches: matches,
        });
        const moved = saved.error?.hint === "scores_changed" || saved.error?.hint === "setup_changed";
        if (moved && tries < 3) continue;
        return doneOrThrow(saved, "game");
      }
    }),

  /** Open a finished game to correct a score. `finish` closes it again. */
  reopen: authedProcedure.input(game).mutation(async ({ ctx, input }) => {
    changedOrThrow(
      await ctx.supabase.from("games").update({ corrections_open: true }, { count: "exact" }).eq("id", input.gameId).eq("status", "complete"),
      "game",
    );
  }),

  /** Every score goes; the players and the settings stay. */
  reset: authedProcedure.input(game).mutation(async ({ ctx, input }) => {
    doneOrThrow(await ctx.supabase.rpc("reset_game", { p_game_id: input.gameId }), "game");
  }),

  delete: authedProcedure.input(game).mutation(async ({ ctx, input }) => {
    doneOrThrow(await ctx.supabase.rpc("delete_game", { p_game_id: input.gameId }), "game");
  }),
});

interface Ctx {
  supabase: SupabaseClient;
  user: { id: string };
}

async function saveSetup(ctx: Ctx, gameId: string, version: number, change: Setup): Promise<number> {
  const saved = await ctx.supabase.rpc("save_game_setup", { p_game_id: gameId, p_version: version, p_setup: setupFor(ctx.user.id, change) });
  // It names a player, a group or a course that has gone since. Trying again wouldn't help; looking again does.
  if (saved.error?.code === "23503") throw new TRPCError({ code: "CONFLICT", message: GAME_REFUSAL_WORD.setup_changed });
  return answerOrThrow(saved, "game");
}

interface GameState {
  status: string;
  corrections_open: boolean;
  scoring_enabled: boolean;
  setup_version: number;
}
const stateOf = async (supabase: SupabaseClient, gameId: string) =>
  rowOrThrow(
    await supabase.from("games").select("status, corrections_open, scoring_enabled, setup_version").eq("id", gameId).maybeSingle<GameState>(),
    { code: "FORBIDDEN", message: NO_ACCESS_WORD },
    "game",
  );

/** A score that wasn't taken says why, with a code the outbox doesn't retry. */
async function scoreSaved(ctx: Ctx, gameId: string, error: { code?: string; message: string; hint?: string | null } | null): Promise<void> {
  if (error?.code === "42501") throw await scoreRefused(ctx, gameId);
  // Taken out of the game while the score was on its way.
  if (error?.code === "23503") throw new TRPCError({ code: "NOT_FOUND", message: SCORE_REFUSAL_WORD.gone });
  doneOrThrow({ error }, "score");
}
async function scoreRefused(ctx: Ctx, gameId: string): Promise<TRPCError> {
  const forbidden = (message: string) => new TRPCError({ code: "FORBIDDEN", message });
  if ((await accessTo(ctx, "game", gameId)) === null) return forbidden(NO_ACCESS_WORD);
  const state = await stateOf(ctx.supabase, gameId);
  if (state.status === "complete" && !state.corrections_open) return forbidden(SCORE_REFUSAL_WORD.finished);
  return forbidden(state.scoring_enabled ? SCORE_REFUSAL_WORD.notYours : SCORE_REFUSAL_WORD.off);
}

/** Clearing a cell that is already clear is fine. One that is still there was refused. */
async function clear(ctx: Ctx, table: "score_entries" | "match_hole_outcomes" | "skins_hole_outcomes", gameId: string, cellKey: Record<string, string | number>) {
  // Zero rows is fine: the cell may be clear already, and the read below tells that from a refusal.
  const gone = await ctx.supabase.from(table).delete({ count: "exact" }).match(cellKey);
  doneOrThrow(gone, "score");
  if (gone.count) return;
  if (maybeRowOrThrow(await ctx.supabase.from(table).select("id").match(cellKey).maybeSingle(), "score")) throw await scoreRefused(ctx, gameId);
}

const SCORE = "player_id, play_group_id, unit_label, value";
const GAME = `id, crew_id, trip_id, competition_id, game_type_id, name, status, scoring_enabled, corrections_open, entry_mode,
  config, modifiers, scorecard_schema, setup_version, started_at, finished_at,
  players:game_players(id, person_id, name, account_id, play_group_id, handicap_strokes, seat, created_at,
    person:people(name, account:accounts(id, avatar_mark, avatar_url)), listed:competition_names(name)),
  groups:play_groups(id, display_name, tee_time, handicap_strokes, created_at),
  matches:game_matches(id, match_number, display_order, side_a_player_id, side_a_group_id, side_b_player_id, side_b_group_id),
  scores:score_entries(${SCORE}),
  holes:match_hole_outcomes(match_id, hole_number, result),
  skins:skins_hole_outcomes(grouping_id, hole_number, result, winner_player_id),
  results:game_results(player_id, play_group_id, position, raw_score)` as const;

interface PlayerRow {
  id: string;
  person_id: string | null;
  name: string | null;
  account_id: string | null;
  play_group_id: string | null;
  handicap_strokes: number | null;
  seat: number | null;
  created_at: string;
  person: { name: string; account: { id: string; avatar_mark: PersonMark | null; avatar_url: string | null } | null } | null;
  listed: { name: string } | null;
}
interface GameRow {
  id: string;
  crew_id: string | null;
  trip_id: string | null;
  competition_id: string | null;
  game_type_id: string | null;
  name: string | null;
  status: PlayedGame["status"];
  scoring_enabled: boolean;
  corrections_open: boolean;
  entry_mode: PlayedGame["entryMode"];
  config: PlayedGame["config"];
  modifiers: PlayedGame["modifiers"];
  scorecard_schema: PlayedGame["scorecardSchema"];
  setup_version: number;
  started_at: string | null;
  finished_at: string | null;
  players: PlayerRow[];
  groups: { id: string; display_name: string | null; tee_time: string | null; handicap_strokes: number | null; created_at: string }[];
  matches: { id: string; match_number: number | null; display_order: number; side_a_player_id: string | null; side_a_group_id: string | null; side_b_player_id: string | null; side_b_group_id: string | null }[];
  scores: { player_id: string | null; play_group_id: string | null; unit_label: string; value: number | null }[];
  holes: { match_id: string; hole_number: number; result: PlayedGame["holes"][number]["result"] }[];
  skins: { grouping_id: string; hole_number: number; result: "won" | "tied"; winner_player_id: string | null }[];
  results: { player_id: string | null; play_group_id: string | null; position: number | null; raw_score: number | null }[];
}

/** The most rows Supabase returns for a table, inside another's rows too, and it doesn't say it stopped (`max_rows`). */
const PAGE = 1000;

/** One request, whatever the format, and one more for each thousand scores: 56 players over 18 holes is past the first. */
async function readGame(supabase: SupabaseClient, gameId: string): Promise<GameRow> {
  const row = rowOrThrow(
    await supabase.from("games").select(GAME).eq("id", gameId).order("id", { referencedTable: "scores" }).maybeSingle().overrideTypes<GameRow, { merge: false }>(),
    { code: "FORBIDDEN", message: NO_ACCESS_WORD },
    "game",
  ) as GameRow;
  for (let last = row.scores.length; last === PAGE; ) {
    const from = row.scores.length;
    const more = rowsOrThrow(await supabase.from("score_entries").select(SCORE).eq("game_id", gameId).order("id").range(from, from + PAGE - 1), "game's scores");
    row.scores.push(...(more as GameRow["scores"]));
    last = more.length;
  }
  return row;
}

/**
 * Which player is the signed-in person: their person row's login in a crew's game, the seat's own in a game with
 * no crew. Null when they are watching. A screen compares against this one id and never works it out itself; with
 * nobody signed in there is no call to make, and it passes null.
 */
const meIn = (row: GameRow, login: string): string | null =>
  row.players.find((p) => (p.person ? p.person.account?.id : p.account_id) === login)?.id ?? null;

function toPlayer(p: PlayerRow): GamePlayer {
  const name = p.person?.name ?? p.listed?.name ?? p.name;
  // Never "Player" (#952). Anyone who sees the game sees the names in it, so this is a failed read.
  if (!name) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't read everyone's names just now. Try again." });
  return {
    id: p.id, name, personId: p.person_id, mark: p.person?.account?.avatar_mark ?? null, avatarUrl: p.person?.account?.avatar_url ?? null,
    groupId: p.play_group_id, strokes: p.handicap_strokes, seat: p.seat,
  };
}
const toMatch = (m: GameRow["matches"][number]): GameMatch => ({
  id: m.id, number: m.match_number, aId: m.side_a_player_id ?? m.side_a_group_id, bId: m.side_b_player_id ?? m.side_b_group_id,
});
const byMade = (a: { created_at: string; id: string }, b: { created_at: string; id: string }) =>
  a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

const toGame = (row: GameRow): PlayedGame => ({
  id: row.id, crewId: row.crew_id, tripId: row.trip_id, competitionId: row.competition_id, gameTypeId: row.game_type_id,
  name: row.name, status: row.status, scoringEnabled: row.scoring_enabled, correctionsOpen: row.corrections_open,
  entryMode: row.entry_mode, config: row.config, modifiers: row.modifiers, scorecardSchema: row.scorecard_schema,
  players: [...row.players].sort((a, b) => (a.seat ?? 1e6) - (b.seat ?? 1e6) || byMade(a, b)).map(toPlayer),
  groups: [...row.groups].sort(byMade).map((g) => ({ id: g.id, name: g.display_name, teeTime: g.tee_time, strokes: g.handicap_strokes })),
  matches: [...row.matches].sort((a, b) => a.display_order - b.display_order || a.id.localeCompare(b.id)).map(toMatch),
  scores: row.scores.map((s) => ({ unitId: (s.player_id ?? s.play_group_id)!, label: s.unit_label, value: s.value })),
  holes: row.holes.map((h) => ({ matchId: h.match_id, hole: h.hole_number, result: h.result })),
  skins: row.skins.map((s) => ({ groupId: s.grouping_id, hole: s.hole_number, result: s.result, winnerId: s.winner_player_id })),
});

/** The result to store, or why there is none. */
function resultOf(played: PlayedGame, placements: Placement[] | undefined) {
  const refuse = (message: string) => new TRPCError({ code: "PRECONDITION_FAILED", message });
  // Its teams' points are Phase 5's; finishing it here would leave the board without them.
  if (played.competitionId) throw refuse(FINISH_REFUSAL_WORD.cup);
  const result = gameResult(played, placements);
  if (result.results.length === 0) {
    const none: Record<string, string> = {
      gtt_stroke_play: FINISH_REFUSAL_WORD.noRound,
      gtt_match_play: FINISH_REFUSAL_WORD.noMatch,
      gtt_skins: FINISH_REFUSAL_WORD.noHoles,
    };
    throw refuse(none[played.gameTypeId ?? ""] ?? FINISH_REFUSAL_WORD.noOrder);
  }
  // A match still going may be left undecided the first time, and not by a correction (#1431).
  if (played.correctionsOpen && [...matchStates(played).values()].some((m) => !m.over)) throw refuse(RELOCK_BLOCKED_MATCHES);
  return result;
}
