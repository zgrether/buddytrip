import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { GOLF_FORMAT_IDS } from "@/lib/golf";
import { comingUp, currentItems, NO_CREW, RECENT, type FinishedGame, type HomeGame, type HomeItem } from "@/lib/home";
import { pageOf, rowsAfter } from "../lib/keyset";
import { MATCHES, matchesOf, seatName, type MatchRow } from "../lib/playedGames";
import { rowsOrThrow } from "../lib/rowOrThrow";
import { authedProcedure, router } from "../trpc";

/**
 * Home (P1-19): what I am in that is on now, coming up or just finished. Three short reads of my own rows in
 * `home_items`, side by side, whose size doesn't grow with what I have played. Each game brings its
 * scores along: for a live one's card, which live messages keep up to date from then on (`useLiveHome`), and so that
 * its sheet can be drawn the moment it's opened.
 */

const OPEN_GAMES = 20;
const EVENTS = 50;

const ITEM = "thing, kind, title, state, locked, starts_on, ends_on, sort_at, crew:crews(id, name, color, mark)" as const;
interface Row {
  thing: string;
  kind: HomeItem["kind"];
  title: string | null;
  state: string;
  locked: boolean;
  starts_on: string | null;
  ends_on: string | null;
  sort_at: string;
  crew: HomeItem["crew"];
  game?: GameRow | null;
}
interface GameRow {
  game_type_id: string | null;
  sheet: string | null;
  owner_account_id: string | null;
  entry_mode: HomeGame["entryMode"];
  config: HomeGame["config"];
  modifiers: HomeGame["modifiers"];
  scorecard_schema: HomeGame["scorecardSchema"];
  organizers: { person_id: string }[];
  players: Player[];
  groups: { id: string; display_name: string | null; handicap_strokes: number | null; created_at: string }[];
  /** Only of a live game. */
  matches?: MatchRow[];
  corrections_open: boolean;
  rules_for_today: string | null;
  scores: { player_id: string | null; play_group_id: string | null; unit_label: string; value: number | null; entered_at: string }[];
  holes?: { match_id: string; hole_number: number; result: HomeGame["holes"][number]["result"]; entered_at: string }[];
  skins?: { grouping_id: string; hole_number: number; result: "won" | "tied"; winner_player_id: string | null; entered_at: string }[];
}
interface Player {
  id: string;
  name: string | null;
  seat: number | null;
  account_id: string | null;
  play_group_id: string | null;
  handicap_strokes: number | null;
  created_at: string;
  account: { display_name: string } | null;
  person: { id: string; name: string; account_id: string | null; role: string } | null;
  listed: { name: string } | null;
}
const PARTS = `game_type_id, sheet, owner_account_id, entry_mode, config, modifiers, scorecard_schema, corrections_open, rules_for_today, organizers:game_organizers(person_id),
  players:game_players(id, name, seat, account_id, play_group_id, handicap_strokes, created_at, account:accounts(display_name), person:people(id, name, account_id, role), listed:competition_names(name)),
  groups:play_groups(id, display_name, handicap_strokes, created_at)` as const;
const SCORE = "player_id, play_group_id, unit_label, value, entered_at" as const;
/** Everything its card says, and its sheet shows. */
const LIVE_GAME = `game:games(${PARTS}, ${MATCHES},
  scores:score_entries(${SCORE}),
  holes:match_hole_outcomes(match_id, hole_number, result, entered_at),
  skins:skins_hole_outcomes(grouping_id, hole_number, result, winner_player_id, entered_at))` as const;
/** A finished round comes without its scores: they'd be most of what Home loads, for a row that shows none. */
const FINISHED_GAME = `game:games(${PARTS}, scores:score_entries(${SCORE}, of:games!inner()))` as const;

const byMade = (a: { created_at: string; id: string }, b: { created_at: string; id: string }) =>
  a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

/** Who I am in a game, and whether I run it, as `play.get` and `my_access` have it for the games on my own Home. */
function toGame(row: GameRow, login: string): HomeGame {
  const players = [...row.players].sort((a, b) => (a.seat ?? 1e6) - (b.seat ?? 1e6) || byMade(a, b));
  const me = players.find((p) => (p.person ? p.person.account_id : p.account_id) === login);
  return {
    config: row.config,
    entryMode: row.entry_mode,
    modifiers: row.modifiers,
    scorecardSchema: row.scorecard_schema,
    players: players.map((p) => ({ id: p.id, name: seatName(p) ?? "", groupId: p.play_group_id, strokes: p.handicap_strokes })),
    groups: [...row.groups].sort(byMade).map((g) => ({ id: g.id, name: g.display_name, strokes: g.handicap_strokes })),
    matches: matchesOf(row.matches ?? []),
    holes: (row.holes ?? []).map((h) => ({ matchId: h.match_id, hole: h.hole_number, result: h.result, at: h.entered_at })),
    skins: (row.skins ?? []).map((s) => ({ groupId: s.grouping_id, hole: s.hole_number, result: s.result, winnerId: s.winner_player_id, at: s.entered_at })),
    meId: me?.id ?? null,
    manage: row.owner_account_id === login || (!!me?.person && (me.person.role === "admin" || row.organizers.some((o) => o.person_id === me.person!.id))),
    correctionsOpen: row.corrections_open,
    hasRules: !!row.rules_for_today,
    scores: row.scores.map((s) => ({ unitId: (s.player_id ?? s.play_group_id)!, label: s.unit_label, value: s.value, at: s.entered_at })),
  };
}

const toItem = (login: string) => (r: Row): HomeItem => ({
  id: r.thing, kind: r.kind, title: r.title, state: r.state, locked: r.locked,
  startsOn: r.starts_on, endsOn: r.ends_on, at: r.sort_at, crew: r.crew, gameTypeId: r.game?.game_type_id ?? null, sheet: r.game?.sheet ?? null,
  game: r.game ? toGame(r.game, login) : null,
});

/** Live games, and those open for scoring that nobody has scored in yet. One still being set up isn't ready. */
const openGames = (db: SupabaseClient, me: string) =>
  db.from("home_items").select(`${ITEM}, ${LIVE_GAME}, ready:games()`)
    .eq("account_id", me).eq("kind", "game").in("state", ["active", "pending"])
    .eq("ready.scoring_enabled", true).or("state.eq.active,ready.not.is.null")
    .order("state").order("sort_at", { ascending: false }).order("thing").limit(OPEN_GAMES)
    .overrideTypes<Row[], { merge: false }>();

/** Trips and competitions that are live, or not over yet. */
const events = (db: SupabaseClient, me: string, today: string) =>
  db.from("home_items").select(ITEM)
    .eq("account_id", me).in("kind", ["competition", "trip"])
    .or(`state.eq.active,ends_on.gte.${today},and(ends_on.is.null,starts_on.gte.${today})`)
    .order("starts_on").order("thing").limit(EVENTS)
    .overrideTypes<Row[], { merge: false }>();

/** An archived crew's games stay in Your games and leave here (D16). */
const finishedGames = (db: SupabaseClient, me: string) =>
  db.from("home_items").select(`${ITEM}, open:crews(), ${FINISHED_GAME}`)
    .eq("account_id", me).eq("kind", "game").eq("state", "complete")
    .not("game.scores.of.sheet", "is", null)
    .is("open.archived_at", null).or("crew_id.is.null,open.not.is.null")
    .order("sort_at", { ascending: false }).order("thing").limit(RECENT + 1)
    .overrideTypes<Row[], { merge: false }>();

/** Your games: one row each, with who won and none of the scores. */
const FINISHED = `thing, title, sort_at, crew:crews(id, name, color, mark),
  game:games!inner(game_type_id, sheet,
    players:game_players(id, name, play_group_id, seat, created_at, account:accounts(display_name), person:people(name), listed:competition_names(name)),
    groups:play_groups(id, display_name),
    first:game_results(player_id, play_group_id), matches:game_matches(margin))` as const;
interface FinishedRow {
  thing: string;
  title: string | null;
  sort_at: string;
  crew: HomeItem["crew"];
  game: {
    game_type_id: string | null;
    sheet: string | null;
    players: { id: string; name: string | null; play_group_id: string | null; seat: number | null; created_at: string; account: { display_name: string } | null; person: { name: string } | null; listed: { name: string } | null }[];
    groups: { id: string; display_name: string | null }[];
    first: { player_id: string | null; play_group_id: string | null }[];
    matches: { margin: string | null }[];
  };
}
/** The games that have a screen: on a score sheet, or a format of golf. */
const PLAYABLE = `sheet.not.is.null,game_type_id.in.(${GOLF_FORMAT_IDS.join(",")})`;

function toFinished({ thing, title, sort_at, crew, game }: FinishedRow): FinishedGame {
  const players = [...game.players].sort((a, b) => (a.seat ?? 1e6) - (b.seat ?? 1e6) || byMade(a, b)).map((p) => ({ id: p.id, name: seatName(p) ?? "", groupId: p.play_group_id }));
  const seat = (r: FinishedRow["game"]["first"][number]) => players.findIndex((p) => p.id === r.player_id || (!!p.groupId && p.groupId === r.play_group_id));
  const first = [...game.first].sort((a, b) => seat(a) - seat(b));
  // A side of a match is its players. A pair on a sheet is what the sheet called it.
  const names = (r: (typeof first)[number]) => {
    const group = game.sheet ? game.groups.find((g) => g.id === r.play_group_id)?.display_name : null;
    return group ? [group] : players.filter((p) => p.id === r.player_id || (!!r.play_group_id && p.groupId === r.play_group_id)).map((p) => p.name);
  };
  return {
    id: thing, title, at: sort_at, crew, gameTypeId: game.game_type_id, sheet: game.sheet,
    winners: first.flatMap(names), tied: first.length > 1, margin: first.length === 1 ? (game.matches[0]?.margin ?? null) : null,
  };
}

/** Every finished game of mine, or those of one crew, or of none. */
const myFinished = z.object({
  crew: z.union([z.uuid(), z.literal(NO_CREW)]).nullish(),
  cursor: z.object({ at: z.string(), id: z.uuid() }).nullish(),
  limit: z.number().int().min(1).max(50).default(30),
});

export const homeRouter = router({
  /**
   * Your games: every finished one, the newest first, a page at a time. An archived crew's are here too (D16). One on a
   * trip or in a competition is that trip's or competition's (D35 (5)), so it has no row to find.
   */
  finished: authedProcedure.input(myFinished).query(async ({ ctx, input: { crew, cursor, limit } }) => {
    let query = ctx.supabase.from("home_items").select(FINISHED)
      .eq("account_id", ctx.user.id).eq("kind", "game").eq("state", "complete")
      .or(PLAYABLE, { referencedTable: "game" }).eq("game.first.position", 1);
    if (crew) query = crew === NO_CREW ? query.is("crew_id", null) : query.eq("crew_id", crew);
    // `lte` says nothing the `or` doesn't; it is what lets the index start at the cursor.
    if (cursor) query = query.lte("sort_at", cursor.at).or(rowsAfter("sort_at", "down", { value: cursor.at, id: cursor.id }, "thing"));
    const rows = rowsOrThrow(await query.order("sort_at", { ascending: false }).order("thing").limit(limit + 1).overrideTypes<FinishedRow[], { merge: false }>(), "games");
    const { page, next } = pageOf(rows.map(toFinished), limit, (g) => g.at);
    return { games: page, nextCursor: next && { at: next.value, id: next.id } };
  }),

  /** What Your games can be narrowed to: the crews with a finished game of mine, and whether any has no crew. */
  finishedIn: authedProcedure.query(async ({ ctx: { supabase, user } }) => {
    const [crews, loose] = await Promise.all([
      supabase.from("crews").select("id, name, mine:home_items!inner(thing)")
        .eq("mine.account_id", user.id).eq("mine.kind", "game").eq("mine.state", "complete")
        .order("name").order("id").limit(1, { referencedTable: "mine" })
        .overrideTypes<{ id: string; name: string }[], { merge: false }>(),
      supabase.from("home_items").select("thing").eq("account_id", user.id).eq("kind", "game").eq("state", "complete").is("crew_id", null).limit(1),
    ]);
    return { crews: rowsOrThrow(crews, "crews").map(({ id, name }) => ({ id, name })), loose: rowsOrThrow(loose, "games").length > 0 };
  }),

  get: authedProcedure.input(z.object({ today: z.iso.date() })).query(async ({ ctx, input: { today } }) => {
    const { supabase, user } = ctx;
    const [open, dated, finished] = await Promise.all([openGames(supabase, user.id), events(supabase, user.id, today), finishedGames(supabase, user.id)]);
    const eventItems = rowsOrThrow(dated, "events").map(toItem(user.id));
    const recent = rowsOrThrow(finished, "games").map(toItem(user.id));
    return {
      current: currentItems(rowsOrThrow(open, "games").map(toItem(user.id)), eventItems, today),
      comingUp: comingUp(eventItems, today),
      recent: recent.slice(0, RECENT),
      /** Your games has more than these. */
      more: recent.length > RECENT,
    };
  }),
});
