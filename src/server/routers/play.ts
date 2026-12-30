import { TRPCError } from "@trpc/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { MOST_FREE } from "@/lib/freeSheet";
import { MAX_STROKES } from "@/lib/handicap";
import { PLAYABLE_GAME_TYPES } from "@/lib/playedGame";
import { ENTRY_PATTERNS, FREE_SHEET, rulesFor, SHEET_GAME_TYPE, sheetById, SHEETS, type SheetRules } from "@/lib/sheets/library";
import { ENTRY_MODES, HOLE_RESULTS, SKIN_RESULTS } from "@/lib/storedNames";
import { GAME_REFUSAL_WORD, NO_ACCESS_WORD, SCORE_REFUSAL_WORD } from "@/lib/vocabulary";
import { accessTo, requireAccess } from "../access";
import { answerOrThrow, changedOrThrow, doneOrThrow } from "../lib/dbRefusal";
import { maybeRowOrThrow, rowOrThrow, rowsOrThrow } from "../lib/rowOrThrow";
import { finishingOf, heldResult, meIn, readGame, resultKey, resultMoved, resultNow, toGame } from "../lib/playedGames";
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
  /** The whole game, which player in it is me, whether it is mine to put in a crew, and the server's time, which a phone stamps its entries by. */
  get: authedProcedure.input(game).query(async ({ ctx, input }) => {
    const access = await requireAccess(ctx, "game", input.gameId, "see");
    const row = await readGame(ctx.supabase, input.gameId);
    return { ...toGame(row), finishing: finishingOf(row, ctx.user.id), crew: row.crew, mine: !row.crew_id && row.owner_account_id === ctx.user.id, crewDeclined: row.crew_declined, courseId: row.course_id, courseName: row.course?.name ?? null, version: row.setup_version, specialRules: row.rules_for_today, startedAt: row.started_at, finishedAt: row.finished_at, correctionId: row.correction_id, results: row.results, meId: meIn(row, ctx.user.id), access, serverTime: serverTime() };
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

  /**
   * The sheet someone kept while signed out becomes their game (GAME_LOOP.md section 5b). Its ids are the phone's, so
   * sending it again finds the game it already made. `me` is which player they are, and `myName` a new account's name.
   */
  saveFreeSheet: authedProcedure
    .input(game.extend({
      title: text(80),
      players: z.array(z.object({ id: z.uuid(), name: z.string().trim().min(1).max(80) })).min(1).max(MOST_FREE),
      scores: z.array(z.object({ playerId: z.uuid(), label, value: points, enteredAt })).max(2000),
      me: id,
      myName: text(80),
    }))
    .mutation(async ({ ctx, input }) => {
      const { supabase } = ctx;
      doneOrThrow(await supabase.rpc("save_free_sheet", {
        p_game_id: input.gameId, p_sheet: FREE_SHEET.id, p_config: { rules: rulesFor(FREE_SHEET) },
        p_players: input.players, p_scores: input.scores, p_me: input.me ?? null, p_my_name: input.myName ?? null,
      }), "game");
      if (input.title) {
        // Zero rows is fine: it has a name already, and a late retry must not undo a newer one.
        doneOrThrow(await supabase.from("games").update({ name: input.title }).eq("id", input.gameId).is("name", null), "game");
      }
      return { id: input.gameId };
    }),

  /** Refused if someone saved since `version` was read. */
  saveSetup: authedProcedure
    .input(game.extend({ version: z.number().int(), setup: setup.extend({ gameTypeId: z.enum(PLAYABLE_GAME_TYPES).optional() }) }))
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

  /**
   * Who entered what a cell holds now, for whoever's own entry it replaced. Null when there is nothing to tell them:
   * it's their own, from another phone, or the game was reset. Who cleared a cell isn't kept.
   */
  whoEntered: authedProcedure
    .input(
      game.extend({ kind: z.enum(["score", "hole", "skin"]).default("score"), playerId: z.uuid().optional(), groupId: z.uuid().optional(), matchId: z.uuid().optional(), label })
        .refine((c) => (c.kind === "score" ? !c.matchId && !c.playerId !== !c.groupId : !c.playerId && (c.kind === "hole" ? !!c.matchId && !c.groupId : !!c.groupId && !c.matchId)), "a cell is a player's, a group's or a match's")
        .refine((c) => c.kind === "score" || hole.safeParse(Number(c.label)).success, "a hole has a number"),
    )
    .query(async ({ ctx, input }): Promise<{ name: string | null } | null> => {
      const { kind, gameId, matchId, groupId } = input;
      const [{ table }, at] =
        kind === "hole" ? [HOLES, holeCell({ gameId, matchId: matchId!, hole: Number(input.label) })]
        : kind === "skin" ? [SKINS, skinCell({ gameId, groupId: groupId!, hole: Number(input.label) })]
        : [SCORES, scoreCell(input)];
      const row = maybeRowOrThrow(
        await ctx.supabase.from(table).select("by:people!submitted_by(name, account:accounts(id))").match(keyOf(at)).maybeSingle<{ by: { name: string; account: { id: string } | null } | null }>(),
        "score",
      );
      if (row) return row.by?.account?.id === ctx.user.id ? null : { name: row.by?.name ?? null };
      return (await lastClear(ctx, at))?.unit_label === null ? null : { name: null };
    }),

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
        const { key, version, results, matches } = await resultNow(ctx.supabase, input.gameId, input.placements);
        const saved = await ctx.supabase.rpc("finish_game", {
          p_game_id: input.gameId, p_version: version, p_scores_key: key, p_results: results, p_matches: matches,
        });
        if (resultMoved(saved.error) && tries < 3) continue;
        // Sent twice, because the first answer was lost: it's finished, with this very result (#1794).
        if (saved.error?.hint === "game_finished" && heldResult(await readGame(ctx.supabase, input.gameId)) === resultKey(results)) return;
        return doneOrThrow(saved, "game");
      }
    }),

  /**
   * Ask whoever runs it to finish it, once nobody has scored for three days. It finishes by itself three days later
   * unless someone scores. Asked again, it answers with the first time.
   */
  askToFinish: authedProcedure.input(game).mutation(async ({ ctx, input }) => {
    const askedAt: string = answerOrThrow(await ctx.supabase.rpc("ask_to_finish", { p_game_id: input.gameId }), "game");
    return { askedAt };
  }),

  /** Open a finished game to correct a score. `finish` closes it again. */
  reopen: authedProcedure.input(game).mutation(async ({ ctx, input }) => {
    changedOrThrow(
      await ctx.supabase.from("games").update({ corrections_open: true }, { count: "exact" }).eq("id", input.gameId).eq("status", "complete"),
      "game",
    );
  }),

  /**
   * Put the scores back to how the game finished, and close the correction, whoever changed them (P3-16). It closes at
   * once when nothing is different. Otherwise nothing happens unless `sure`, and `closed` is false: ask first.
   */
  cancelCorrection: authedProcedure.input(game.extend({ correctionId: z.uuid(), sure: z.boolean() })).mutation(async ({ ctx, input }) => {
    const { data, error } = await ctx.supabase.rpc("cancel_correction", { p_game_id: input.gameId, p_correction_id: input.correctionId, p_sure: input.sure });
    // Saved or canceled already: by someone else, or by this very call, whose first answer was lost.
    if (error?.hint === "correction_over") return { closed: true };
    const closed: boolean = answerOrThrow({ data: data as boolean | null, error }, "game");
    return { closed };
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
const scoreCell = (c: { gameId: string; playerId?: string; groupId?: string; label: string }): EntryCell => {
  const owner = c.playerId ? { column: "player_id" as const, id: c.playerId } : { column: "play_group_id" as const, id: c.groupId! };
  return { gameId: c.gameId, owner, unit: "unit_label", label: c.label, unique: `game_id,${owner.column},unit_label` };
};
const holeCell = (c: Omit<z.output<typeof matchHole>, "enteredAt">): EntryCell => ({
  gameId: c.gameId, owner: { column: "match_id", id: c.matchId }, unit: "hole_number", label: String(c.hole), unique: "match_id,hole_number",
});
const skinCell = (c: Omit<z.output<typeof skin>, "enteredAt">): EntryCell => ({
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
  const clear = await lastClear(ctx, at);
  if (!clear) throw await scoreRefused(ctx, at.gameId); // the game went, or their place in it
  return { saved: true, value: null, at: clear.cleared_at };
}

/** The cell's own clear, or the game's reset (which has no label), whichever is later. */
async function lastClear({ supabase }: Ctx, at: EntryCell): Promise<{ cleared_at: string; unit_label: string | null } | undefined> {
  const clears = rowsOrThrow(
    await supabase.from("cleared_cells").select("cleared_at, unit_label").eq("game_id", at.gameId)
      .or(`unit_label.is.null,and(${at.owner.column}.eq.${at.owner.id},unit_label.eq."${at.label.replace(/["\\]/g, "\\$&")}")`)
      .order("cleared_at", { ascending: false }).limit(1),
    "score",
  ) as { cleared_at: string; unit_label: string | null }[];
  return clears[0];
}
