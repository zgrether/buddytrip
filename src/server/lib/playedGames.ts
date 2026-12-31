import { TRPCError } from "@trpc/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RELOCK_BLOCKED_MATCHES } from "@/lib/gameLifecycle";
import { finishRefusal, gameResult, type ClearedCell, type GameMatch, type GamePlayer, type PlayedGame, type Placement, type ResultRow } from "@/lib/playedGame";
import type { CrewColor, CrewMark, PersonMark } from "@/lib/storedNames";
import { FINISH_REFUSAL_WORD, NO_ACCESS_WORD } from "@/lib/vocabulary";
import { answerOrThrow } from "./dbRefusal";
import { rowOrThrow, rowsOrThrow } from "./rowOrThrow";

/**
 * Reading a game of the new kind, and what finishing it would store. The app's own procedures (`play.ts`) and the
 * worker, which finishes a game nobody is coming back to, both ask here.
 */

const SCORE = "player_id, play_group_id, unit_label, value, entered_at, submitted_at";
export const MATCHES = "matches:game_matches(id, match_number, display_order, side_a_player_id, side_a_group_id, side_b_player_id, side_b_group_id)" as const;
/** A person as their circle needs them. */
const FACE = "id, name, account:accounts(id, avatar_mark, avatar_url)";
const GAME = `id, crew_id, owner_account_id, crew_declined, trip_id, competition_id, game_type_id, sheet, name, status, scoring_enabled, corrections_open, correction_id, entry_mode,
  config, modifiers, scorecard_schema, setup_version, rules_for_today, started_at, finished_at, course_id, crew:crews(name, color, mark, archived_at), course:courses!games_course_id_fkey(name),
  players:game_players(id, person_id, name, account_id, play_group_id, handicap_strokes, seat, created_at, account:accounts(display_name, avatar_mark, avatar_url),
    person:people(name, account:accounts(id, avatar_mark, avatar_url)), listed:competition_names(name)),
  groups:play_groups(id, display_name, tee_time, handicap_strokes, created_at),
  ${MATCHES},
  scores:score_entries(${SCORE}),
  holes:match_hole_outcomes(match_id, hole_number, result, entered_at, submitted_at),
  skins:skins_hole_outcomes(grouping_id, hole_number, result, winner_player_id, entered_at, submitted_at),
  clears:cleared_cells(player_id, play_group_id, match_id, grouping_id, unit_label, cleared_at, arrived_at),
  results:game_results(player_id, play_group_id, position, raw_score),
  finish_asked_at, asker:people!games_finish_asked_by_fkey(${FACE}),
  organizers:game_organizers(created_at, person:people!game_organizers_person_id_fkey(${FACE}, state))` as const;

interface FaceRow {
  id: string;
  name: string;
  account: { id: string; avatar_mark: PersonMark | null; avatar_url: string | null } | null;
}
interface PlayerRow {
  id: string;
  person_id: string | null;
  name: string | null;
  account_id: string | null;
  play_group_id: string | null;
  handicap_strokes: number | null;
  seat: number | null;
  created_at: string;
  /** The login whose seat it is, in a game with no crew. */
  account: { display_name: string; avatar_mark: PersonMark | null; avatar_url: string | null } | null;
  person: { name: string; account: { id: string; avatar_mark: PersonMark | null; avatar_url: string | null } | null } | null;
  listed: { name: string } | null;
}
export interface MatchRow {
  id: string;
  match_number: number | null;
  display_order: number;
  side_a_player_id: string | null;
  side_a_group_id: string | null;
  side_b_player_id: string | null;
  side_b_group_id: string | null;
}
interface GameRow {
  id: string;
  crew_id: string | null;
  /** Whose it is, while it has no crew. */
  owner_account_id: string | null;
  crew_declined: boolean;
  crew: { name: string; color: CrewColor; mark: CrewMark; archived_at: string | null } | null;
  course_id: string | null;
  course: { name: string } | null;
  trip_id: string | null;
  competition_id: string | null;
  game_type_id: string | null;
  sheet: string | null;
  name: string | null;
  status: PlayedGame["status"];
  scoring_enabled: boolean;
  corrections_open: boolean;
  /** The correction that's open, when its scores can go back to how the game finished (migration 017). */
  correction_id: string | null;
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
  matches: MatchRow[];
  scores: { player_id: string | null; play_group_id: string | null; unit_label: string; value: number | null; entered_at: string; submitted_at: string }[];
  holes: { match_id: string; hole_number: number; result: PlayedGame["holes"][number]["result"]; entered_at: string; submitted_at: string }[];
  skins: { grouping_id: string; hole_number: number; result: "won" | "tied"; winner_player_id: string | null; entered_at: string; submitted_at: string }[];
  clears: { player_id: string | null; play_group_id: string | null; match_id: string | null; grouping_id: string | null; unit_label: string | null; cleared_at: string; arrived_at: string }[];
  results: { player_id: string | null; play_group_id: string | null; position: number | null; raw_score: number | null }[];
  finish_asked_at: string | null;
  asker: FaceRow | null;
  organizers: { created_at: string; person: (FaceRow & { state: string }) | null }[];
}

/** The most rows Supabase returns for a table, inside another's rows too, and it doesn't say it stopped (`max_rows`). */
const PAGE = 1000;

export const resultKey = (rows: readonly ResultRow[]) =>
  JSON.stringify(rows.map((r) => [r.playerId ?? r.groupId, r.position, r.rawScore]).sort());
/** A finished game's stored result, and null for one that isn't finished. */
export const heldResult = (row: GameRow) =>
  row.status === "complete"
    ? resultKey(row.results.map((r) => ({ playerId: r.player_id ?? undefined, groupId: r.play_group_id ?? undefined, valueKind: "rank", position: r.position ?? 0, rawScore: r.raw_score })))
    : null;

/** One request, whatever the format, and one more for each thousand scores: 56 players over 18 holes is past the first. */
export async function readGame(supabase: SupabaseClient, gameId: string): Promise<GameRow> {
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
export const meIn = (row: GameRow, login: string): string | null =>
  row.players.find((p) => (p.person ? p.person.account?.id : p.account_id) === login)?.id ?? null;

/**
 * What a seat is called: its person in the crew, its name in the competition, its own login (#1824), or what was typed.
 * Only its owner sees a game with no crew, so whoever reads the seat may read the login.
 */
export const seatName = (p: { name: string | null; person: { name: string } | null; listed: { name: string } | null; account: { display_name: string } | null }) =>
  p.person?.name ?? p.listed?.name ?? p.account?.display_name ?? p.name;

function toPlayer(p: PlayerRow): GamePlayer {
  const name = seatName(p);
  const account = p.person ? p.person.account : p.account;
  // Never "Player" (#952). Anyone who sees the game sees the names in it, so this is a failed read.
  if (!name) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't read everyone's names just now. Try again." });
  return {
    id: p.id, name, personId: p.person_id, mark: account?.avatar_mark ?? null, avatarUrl: account?.avatar_url ?? null,
    groupId: p.play_group_id, strokes: p.handicap_strokes, seat: p.seat, joinedAt: p.created_at,
  };
}
const toFace = (p: FaceRow) => ({ id: p.id, name: p.name, mark: p.account?.avatar_mark ?? null, photo: p.account?.avatar_url ?? null });
/**
 * What a sheet says about finishing it, to one login. The organizer is the first one still in the crew, and null when
 * only the crew's admins run it. An admin who isn't an organizer isn't `iOrganize`, though they can finish it too.
 */
export function finishingOf(row: GameRow, login: string) {
  const organizers = row.organizers.filter((o) => o.person?.state === "member").sort((a, b) => a.created_at.localeCompare(b.created_at)).map((o) => o.person!);
  return {
    organizer: organizers[0] ? toFace(organizers[0]) : null,
    iOrganize: organizers.some((p) => p.account?.id === login),
    askedBy: row.asker && toFace(row.asker),
    iAsked: row.asker?.account?.id === login,
    askedAt: row.finish_asked_at,
    lastScoredAt: lastScored(row),
  };
}
/** When a score, a correction or a clear last reached the database, as `private.last_scored` has it. */
const lastScored = (row: GameRow): string | null =>
  [...row.scores.map((s) => s.submitted_at), ...row.holes.map((h) => h.submitted_at), ...row.skins.map((s) => s.submitted_at), ...row.clears.map((c) => c.arrived_at)]
    .reduce<string | null>((last, at) => (last && Date.parse(last) >= Date.parse(at) ? last : at), null);

export const matchesOf = (rows: readonly MatchRow[]): GameMatch[] => [...rows].sort((a, b) => a.display_order - b.display_order || a.id.localeCompare(b.id)).map((m) => ({
  id: m.id, number: m.match_number, aId: m.side_a_player_id ?? m.side_a_group_id, bId: m.side_b_player_id ?? m.side_b_group_id,
}));
const byMade = (a: { created_at: string; id: string }, b: { created_at: string; id: string }) =>
  a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

function toClear(c: GameRow["clears"][number]): ClearedCell {
  const at = c.cleared_at;
  if (c.unit_label === null) return { kind: null, at };
  if (c.match_id) return { kind: "hole", unitId: c.match_id, label: c.unit_label, at };
  if (c.grouping_id) return { kind: "skin", unitId: c.grouping_id, label: c.unit_label, at };
  return { kind: "score", unitId: (c.player_id ?? c.play_group_id)!, label: c.unit_label, at };
}

export const toGame = (row: GameRow): PlayedGame => ({
  id: row.id, crewId: row.crew_id, tripId: row.trip_id, competitionId: row.competition_id, gameTypeId: row.game_type_id, sheet: row.sheet,
  name: row.name, status: row.status, scoringEnabled: row.scoring_enabled, correctionsOpen: row.corrections_open,
  entryMode: row.entry_mode, config: row.config, modifiers: row.modifiers, scorecardSchema: row.scorecard_schema,
  players: [...row.players].sort((a, b) => (a.seat ?? 1e6) - (b.seat ?? 1e6) || byMade(a, b)).map(toPlayer),
  groups: [...row.groups].sort(byMade).map((g) => ({ id: g.id, name: g.display_name, teeTime: g.tee_time, strokes: g.handicap_strokes })),
  matches: matchesOf(row.matches),
  scores: row.scores.map((s) => ({ unitId: (s.player_id ?? s.play_group_id)!, label: s.unit_label, value: s.value, at: s.entered_at })),
  holes: row.holes.map((h) => ({ matchId: h.match_id, hole: h.hole_number, result: h.result, at: h.entered_at })),
  skins: row.skins.map((s) => ({ groupId: s.grouping_id, hole: s.hole_number, result: s.result, winnerId: s.winner_player_id, at: s.entered_at })),
  clears: row.clears.map(toClear),
});

/** The result to store, with the setup it came from. Throws PRECONDITION_FAILED, and why, when there is none. */
export function resultOf(row: GameRow, placements?: Placement[]) {
  const played = toGame(row);
  const refuse = (message: string) => new TRPCError({ code: "PRECONDITION_FAILED", message });
  const result = gameResult(played, placements);
  const refusal = finishRefusal(played, result);
  // Its teams' points are Phase 5's; finishing it here would leave the board without them.
  if (played.competitionId && refusal !== RELOCK_BLOCKED_MATCHES) throw refuse(FINISH_REFUSAL_WORD.cup);
  if (refusal) throw refuse(refusal);
  return { version: row.setup_version, ...result };
}

/** What finishing it now would store, for a signed-in person, with the scores that came from. */
export async function resultNow(supabase: SupabaseClient, gameId: string, placements?: Placement[]) {
  // The key is read before the scores: one that lands between the two makes the key old, never the results.
  const key: string = answerOrThrow(await supabase.rpc("game_scores_key", { p_game_id: gameId }), "game's scores");
  return { key, ...resultOf(await readGame(supabase, gameId), placements) };
}
/** Refused because a score or the setup changed since: work it out again. */
export const resultMoved = (error: { hint?: string | null } | null) => error?.hint === "scores_changed" || error?.hint === "setup_changed";
