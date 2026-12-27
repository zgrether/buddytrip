import { TRPCError } from "@trpc/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { MAX_STROKES } from "@/lib/handicap";
import { RELOCK_BLOCKED_MATCHES } from "@/lib/gameLifecycle";
import {
  gameResult,
  matchStates,
  PLAYABLE_GAME_TYPES,
  type ClearedCell,
  type GameMatch,
  type GamePlayer,
  type PlayedGame,
  type Placement,
  type ResultRow,
} from "@/lib/playedGame";
import { ENTRY_PATTERNS, rulesFor, SHEET_GAME_TYPE, sheetById, SHEETS, type SheetRules } from "@/lib/sheets/library";
import { ENTRY_MODES, HOLE_RESULTS, SKIN_RESULTS, type CrewColor, type CrewMark, type PersonMark } from "@/lib/storedNames";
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

/** A sheet game's own rules, whole. */
const sheetRules = z.object({
  players: z.object({ least: z.number().int().min(1).max(200), most: z.number().int().min(1).max(200).nullable() }),
  sides: z.enum(["each", "partners", "either"]),
  entry: z.enum(ENTRY_PATTERNS),
  roundWord: z.enum(["Round", "Hand", "Turn", "End"]),
  negatives: z.boolean(),
  step: z.number().int().min(1).max(1000),
  startsAt: points,
  counts: z.enum(["up", "down"]),
  endsWhen: z.enum(["called", "total", "rounds"]),
  endsAt: points.nullable(),
  endsHow: z.enum(["finish_round", "at_once", "one_more_turn"]),
  landing: z.enum(["reach", "exact"]),
  wins: z.enum(["highest", "lowest"]),
  winBy: z.number().int().min(1).max(1000),
  ties: z.enum(["shared", "play_on"]),
}).refine((r) => (r.endsWhen === "called") === (r.endsAt === null), "an end has a number, and a called one has none") satisfies z.ZodType<SheetRules>;

/** Every part is optional; a list is the whole list, each row with its own id, new ones included. */
const setup = z.object({
  name: text(80),
  entryMode: z.enum(ENTRY_MODES),
  config: z.object({ rules: sheetRules.optional() }).catchall(z.unknown()),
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

/**
 * When the person made this entry, by the server's clock. A retry sends the entry's first time again, never a new
 * one: the newest entry for a cell wins, whatever order they arrive in (P1-28).
 */
const enteredAt = z.iso.datetime({ offset: true });

const cell = game.extend({ enteredAt, playerId: z.uuid().optional(), groupId: z.uuid().optional(), label })
  .refine((c) => !c.playerId !== !c.groupId, "a score is a player's or a group's");
const matchHole = game.extend({ enteredAt, matchId: z.uuid(), hole });
const skin = game.extend({ enteredAt, groupId: z.uuid(), hole });

export const playRouter = router({
  /** The whole game, which player in it is me, and the server's time, which a phone stamps its entries by. */
  get: authedProcedure.input(game).query(async ({ ctx, input }) => {
    const access = await requireAccess(ctx, "game", input.gameId, "see");
    const row = await readGame(ctx.supabase, input.gameId);
    return { ...toGame(row), crew: row.crew, version: row.setup_version, specialRules: row.rules_for_today, startedAt: row.started_at, finishedAt: row.finished_at, results: row.results, meId: meIn(row, ctx.user.id), access, serverTime: serverTime() };
  }),

  /**
   * Start a game, set up and open for scoring. The caller makes the game's id, so a retry after a lost answer
   * finds the game it already made. If the setup is refused, no half-made game is left behind.
   */
  start: authedProcedure
    .input(game.extend({ crewId: id, tripId: id, gameTypeId: z.enum(PLAYABLE_GAME_TYPES), sheet: z.enum(SHEETS.map((s) => s.id)).nullish(), setup })
      .refine((g) => !g.sheet || g.gameTypeId === SHEET_GAME_TYPE, "a sheet has its own game type"))
    .mutation(async ({ ctx, input }) => {
      const { supabase } = ctx;
      const home = input.crewId ? { crew_id: input.crewId, trip_id: input.tripId ?? null } : { owner_account_id: ctx.user.id };
      const made = await supabase.from("games").insert({ id: input.gameId, ...home, game_type_id: input.gameTypeId, sheet: input.sheet ?? null, name: input.setup.name ?? null });
      if (made.error?.code === "23505") {
        await requireAccess(ctx, "game", input.gameId, "manage");
        const known = await stateOf(supabase, input.gameId);
        if (known.scoring_enabled) return { id: input.gameId, version: known.setup_version };
      } else doneOrThrow(made, "game");
      // The game keeps its own copy of its sheet's rules, so a later change to the library never changes it.
      const sheet = sheetById(input.sheet);
      const config = sheet ? { ...input.setup.config, rules: input.setup.config?.rules ?? rulesFor(sheet) } : input.setup.config;
      try {
        const { setup_version } = await stateOf(supabase, input.gameId);
        return { id: input.gameId, version: await saveSetup(ctx, input.gameId, setup_version, { ...input.setup, ...(config && { config }), scoring: true }) };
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

  /** A player leaves, and so do their scores. Not from a finished game. */
  removePlayer: authedProcedure.input(game.extend({ playerId: z.uuid() })).mutation(async ({ ctx, input }) => {
    const version: number = answerOrThrow(await ctx.supabase.rpc("remove_player", { p_game_id: input.gameId, p_player_id: input.playerId }), "player");
    return { version };
  }),

  /** Every save and clear answers with what the cell holds now: an older entry changes nothing and learns the newer. */
  setScore: authedProcedure.input(cell.safeExtend({ value: points })).mutation(({ ctx, input }) =>
    saveEntry(ctx, SCORES, scoreCell(input), input.enteredAt, { value: input.value }),
  ),
  clearScore: authedProcedure.input(cell).mutation(({ ctx, input }) => clearEntry(ctx, SCORES, scoreCell(input), input.enteredAt)),

  /** Who won a hole of a match, when the game keeps winners and not scores. */
  setHole: authedProcedure.input(matchHole.extend({ result: z.enum(HOLE_RESULTS) })).mutation(({ ctx, input }) =>
    saveEntry(ctx, HOLES, holeCell(input), input.enteredAt, { result: input.result }),
  ),
  clearHole: authedProcedure.input(matchHole).mutation(({ ctx, input }) => clearEntry(ctx, HOLES, holeCell(input), input.enteredAt)),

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
      return saveEntry(ctx, SKINS, skinCell(input), input.enteredAt, { result: input.result, winner_player_id: input.winnerId ?? null });
    }),
  clearSkin: authedProcedure.input(skin).mutation(({ ctx, input }) => clearEntry(ctx, SKINS, skinCell(input), input.enteredAt)),

  /** Finish it, or finish a correction. A generic game with no sheet takes its finishing order; the rest are worked out here. */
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
        // Sent twice, because the first answer was lost: it's finished, with this very result (#1794).
        if (saved.error?.hint === "game_finished" && heldResult(await readGame(ctx.supabase, input.gameId)) === resultKey(results)) return;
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

  /** Every score entered before it goes; the players and the settings stay. Sent twice, the second does nothing. */
  reset: authedProcedure.input(game.extend({ enteredAt })).mutation(async ({ ctx, input }) => {
    const { error } = await ctx.supabase.rpc("reset_game", { p_game_id: input.gameId, p_entered_at: input.enteredAt });
    if (error?.hint === "clock_ahead") return clockAhead();
    doneOrThrow({ error }, "game");
    return { saved: true as const };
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

const serverTime = () => new Date().toISOString();

/** The entry's time is over a minute ahead of ours. Not lost: the phone sets its clock by this and sends it again. */
const clockAhead = () => ({ saved: false as const, reason: "clockAhead" as const, serverTime: serverTime() });

/** One of the three tables people score in: its cell, as the table and as `cleared_cells` name it, and what it holds. */
interface EntryTable<V> {
  table: "score_entries" | "match_hole_outcomes" | "skins_hole_outcomes";
  holds: string;
  valueOf: (row: Record<string, unknown>) => V;
}
interface EntryCell {
  gameId: string;
  owner: { column: "player_id" | "play_group_id" | "match_id" | "grouping_id"; id: string };
  unit: "unit_label" | "hole_number";
  label: string;
  unique: string;
}
const SCORES: EntryTable<number | null> = { table: "score_entries", holds: "value", valueOf: (r) => r.value as number | null };
const HOLES: EntryTable<(typeof HOLE_RESULTS)[number]> = {
  table: "match_hole_outcomes", holds: "result", valueOf: (r) => r.result as (typeof HOLE_RESULTS)[number],
};
const SKINS: EntryTable<{ result: (typeof SKIN_RESULTS)[number]; winnerId: string | null }> = {
  table: "skins_hole_outcomes", holds: "result, winner_player_id",
  valueOf: (r) => ({ result: r.result as (typeof SKIN_RESULTS)[number], winnerId: r.winner_player_id as string | null }),
};
const scoreCell = (c: z.output<typeof cell>): EntryCell => {
  const owner = c.playerId ? { column: "player_id" as const, id: c.playerId } : { column: "play_group_id" as const, id: c.groupId! };
  return { gameId: c.gameId, owner, unit: "unit_label", label: c.label, unique: `game_id,${owner.column},unit_label` };
};
const holeCell = (c: z.output<typeof matchHole>): EntryCell => ({
  gameId: c.gameId, owner: { column: "match_id", id: c.matchId }, unit: "hole_number", label: String(c.hole), unique: "match_id,hole_number",
});
const skinCell = (c: z.output<typeof skin>): EntryCell => ({
  gameId: c.gameId, owner: { column: "grouping_id", id: c.groupId }, unit: "hole_number", label: String(c.hole), unique: "grouping_id,hole_number",
});
const keyOf = (at: EntryCell) => ({ game_id: at.gameId, [at.owner.column]: at.owner.id, [at.unit]: at.label });

async function saveEntry<V>(ctx: Ctx, t: EntryTable<V>, at: EntryCell, enteredAt: string, holds: Record<string, unknown>) {
  const saved = await ctx.supabase.from(t.table)
    .upsert({ ...keyOf(at), ...holds, entered_at: enteredAt }, { onConflict: at.unique })
    .select(`${t.holds}, entered_at`).maybeSingle<Record<string, unknown>>();
  if (saved.error?.hint === "clock_ahead") return clockAhead();
  await scoreSaved(ctx, at.gameId, saved.error);
  return saved.data ? { saved: true as const, value: t.valueOf(saved.data), at: saved.data.entered_at as string } : heldNow(ctx, t, at);
}

async function clearEntry<V>(ctx: Ctx, t: EntryTable<V>, at: EntryCell, enteredAt: string) {
  const { error } = await ctx.supabase.rpc("clear_entry", { p_game_id: at.gameId, p_unit_label: at.label, p_entered_at: enteredAt, [`p_${at.owner.column}`]: at.owner.id });
  if (error?.hint === "clock_ahead") return clockAhead();
  await scoreSaved(ctx, at.gameId, error);
  return heldNow(ctx, t, at);
}

/**
 * What a cell holds and since when, for an entry the database passed over: something as new was already there. The
 * same entry sent twice finds itself. Null is a cleared cell.
 */
async function heldNow<V>(ctx: Ctx, t: EntryTable<V>, at: EntryCell): Promise<{ saved: true; value: V | null; at: string }> {
  const { supabase } = ctx;
  const row = maybeRowOrThrow(
    await supabase.from(t.table).select(`${t.holds}, entered_at`).match(keyOf(at)).maybeSingle<Record<string, unknown>>(),
    "score",
  );
  if (row) return { saved: true, value: t.valueOf(row), at: row.entered_at as string };
  // The cell's own clear, or the game's reset, whichever is later.
  const clears = rowsOrThrow(
    await supabase.from("cleared_cells").select("cleared_at").eq("game_id", at.gameId)
      .or(`unit_label.is.null,and(${at.owner.column}.eq.${at.owner.id},unit_label.eq."${at.label.replace(/["\\]/g, "\\$&")}")`)
      .order("cleared_at", { ascending: false }).limit(1),
    "score",
  ) as { cleared_at: string }[];
  if (!clears[0]) throw await scoreRefused(ctx, at.gameId); // the game went, or their place in it
  return { saved: true, value: null, at: clears[0].cleared_at };
}

const SCORE = "player_id, play_group_id, unit_label, value, entered_at";
const GAME = `id, crew_id, trip_id, competition_id, game_type_id, sheet, name, status, scoring_enabled, corrections_open, entry_mode,
  config, modifiers, scorecard_schema, setup_version, rules_for_today, started_at, finished_at, crew:crews(name, color, mark),
  players:game_players(id, person_id, name, account_id, play_group_id, handicap_strokes, seat, created_at,
    person:people(name, account:accounts(id, avatar_mark, avatar_url)), listed:competition_names(name)),
  groups:play_groups(id, display_name, tee_time, handicap_strokes, created_at),
  matches:game_matches(id, match_number, display_order, side_a_player_id, side_a_group_id, side_b_player_id, side_b_group_id),
  scores:score_entries(${SCORE}),
  holes:match_hole_outcomes(match_id, hole_number, result, entered_at),
  skins:skins_hole_outcomes(grouping_id, hole_number, result, winner_player_id, entered_at),
  clears:cleared_cells(player_id, play_group_id, match_id, grouping_id, unit_label, cleared_at),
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
  crew: { name: string; color: CrewColor; mark: CrewMark } | null;
  trip_id: string | null;
  competition_id: string | null;
  game_type_id: string | null;
  sheet: string | null;
  name: string | null;
  status: PlayedGame["status"];
  scoring_enabled: boolean;
  corrections_open: boolean;
  entry_mode: PlayedGame["entryMode"];
  config: PlayedGame["config"];
  modifiers: PlayedGame["modifiers"];
  scorecard_schema: PlayedGame["scorecardSchema"];
  setup_version: number;
  rules_for_today: string | null;
  started_at: string | null;
  finished_at: string | null;
  players: PlayerRow[];
  groups: { id: string; display_name: string | null; tee_time: string | null; handicap_strokes: number | null; created_at: string }[];
  matches: { id: string; match_number: number | null; display_order: number; side_a_player_id: string | null; side_a_group_id: string | null; side_b_player_id: string | null; side_b_group_id: string | null }[];
  scores: { player_id: string | null; play_group_id: string | null; unit_label: string; value: number | null; entered_at: string }[];
  holes: { match_id: string; hole_number: number; result: PlayedGame["holes"][number]["result"]; entered_at: string }[];
  skins: { grouping_id: string; hole_number: number; result: "won" | "tied"; winner_player_id: string | null; entered_at: string }[];
  clears: { player_id: string | null; play_group_id: string | null; match_id: string | null; grouping_id: string | null; unit_label: string | null; cleared_at: string }[];
  results: { player_id: string | null; play_group_id: string | null; position: number | null; raw_score: number | null }[];
}

/** The most rows Supabase returns for a table, inside another's rows too, and it doesn't say it stopped (`max_rows`). */
const PAGE = 1000;

const resultKey = (rows: readonly ResultRow[]) =>
  JSON.stringify(rows.map((r) => [r.playerId ?? r.groupId, r.position, r.rawScore]).sort());
/** A finished game's stored result, and null for one that isn't finished. */
const heldResult = (row: GameRow) =>
  row.status === "complete"
    ? resultKey(row.results.map((r) => ({ playerId: r.player_id ?? undefined, groupId: r.play_group_id ?? undefined, valueKind: "rank", position: r.position ?? 0, rawScore: r.raw_score })))
    : null;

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

function toClear(c: GameRow["clears"][number]): ClearedCell {
  const at = c.cleared_at;
  if (c.unit_label === null) return { kind: null, at };
  if (c.match_id) return { kind: "hole", unitId: c.match_id, label: c.unit_label, at };
  if (c.grouping_id) return { kind: "skin", unitId: c.grouping_id, label: c.unit_label, at };
  return { kind: "score", unitId: (c.player_id ?? c.play_group_id)!, label: c.unit_label, at };
}

const toGame = (row: GameRow): PlayedGame => ({
  id: row.id, crewId: row.crew_id, tripId: row.trip_id, competitionId: row.competition_id, gameTypeId: row.game_type_id, sheet: row.sheet,
  name: row.name, status: row.status, scoringEnabled: row.scoring_enabled, correctionsOpen: row.corrections_open,
  entryMode: row.entry_mode, config: row.config, modifiers: row.modifiers, scorecardSchema: row.scorecard_schema,
  players: [...row.players].sort((a, b) => (a.seat ?? 1e6) - (b.seat ?? 1e6) || byMade(a, b)).map(toPlayer),
  groups: [...row.groups].sort(byMade).map((g) => ({ id: g.id, name: g.display_name, teeTime: g.tee_time, strokes: g.handicap_strokes })),
  matches: [...row.matches].sort((a, b) => a.display_order - b.display_order || a.id.localeCompare(b.id)).map(toMatch),
  scores: row.scores.map((s) => ({ unitId: (s.player_id ?? s.play_group_id)!, label: s.unit_label, value: s.value, at: s.entered_at })),
  holes: row.holes.map((h) => ({ matchId: h.match_id, hole: h.hole_number, result: h.result, at: h.entered_at })),
  skins: row.skins.map((s) => ({ groupId: s.grouping_id, hole: s.hole_number, result: s.result, winnerId: s.winner_player_id, at: s.entered_at })),
  clears: row.clears.map(toClear),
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
    throw refuse(none[played.gameTypeId ?? ""] ?? (played.sheet ? FINISH_REFUSAL_WORD.noScores : FINISH_REFUSAL_WORD.noOrder));
  }
  // A match still going may be left undecided the first time, and not by a correction (#1431).
  if (played.correctionsOpen && [...matchStates(played).values()].some((m) => !m.over)) throw refuse(RELOCK_BLOCKED_MATCHES);
  return result;
}
