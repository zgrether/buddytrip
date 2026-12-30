import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { GOLF_FORMAT_IDS } from "@/lib/golf";
import { comingUp, currentItems, NO_CREW, RECENT, type FinishedGame, type HomeItem } from "@/lib/home";
import { pageOf, rowsAfter } from "../lib/keyset";
import { FINISHED_PARTS, toFinished, type FinishedParts } from "../lib/finishedGames";
import { PARTS, SCORE, LIVE_PARTS, toCard, type CardRow } from "../lib/gameCards";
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
  game?: CardRow | null;
}
/** A finished round comes without its scores: they'd be most of what Home loads, for a row that shows none. */
const FINISHED_GAME = `game:games(${PARTS}, scores:score_entries(${SCORE}, of:games!inner()))` as const;

const toItem = (login: string) => (r: Row): HomeItem => ({
  id: r.thing, kind: r.kind, title: r.title, state: r.state, locked: r.locked,
  startsOn: r.starts_on, endsOn: r.ends_on, at: r.sort_at, crew: r.crew, gameTypeId: r.game?.game_type_id ?? null, sheet: r.game?.sheet ?? null,
  game: r.game ? toCard(r.game, login) : null,
});

/** Live games, and those open for scoring that nobody has scored in yet. One still being set up isn't ready. */
const openGames = (db: SupabaseClient, me: string) =>
  db.from("home_items").select(`${ITEM}, game:games(${LIVE_PARTS}), ready:games()`)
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

const FINISHED = `thing, title, sort_at, crew:crews(id, name, color, mark), game:games!inner(${FINISHED_PARTS})` as const;
interface FinishedRow {
  thing: string;
  title: string | null;
  sort_at: string;
  crew: HomeItem["crew"];
  game: FinishedParts;
}
/** The games that have a screen: on a score sheet, or a format of golf. */
const PLAYABLE = `sheet.not.is.null,game_type_id.in.(${GOLF_FORMAT_IDS.join(",")})`;

function finishedRow({ thing, title, sort_at, crew, game }: FinishedRow): FinishedGame {
  const { gameTypeId, sheet, winners, tied, margin, correctionsOpen } = toFinished(game);
  return { id: thing, title, at: sort_at, crew, gameTypeId, sheet, winners, tied, margin, correctionsOpen };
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
      .or(PLAYABLE, { referencedTable: "game" }).eq("game.results.position", 1);
    if (crew) query = crew === NO_CREW ? query.is("crew_id", null) : query.eq("crew_id", crew);
    // `lte` says nothing the `or` doesn't; it is what lets the index start at the cursor.
    if (cursor) query = query.lte("sort_at", cursor.at).or(rowsAfter("sort_at", "down", { value: cursor.at, id: cursor.id }, "thing"));
    const rows = rowsOrThrow(await query.order("sort_at", { ascending: false }).order("thing").limit(limit + 1).overrideTypes<FinishedRow[], { merge: false }>(), "games");
    const { page, next } = pageOf(rows.map(finishedRow), limit, (g) => g.at);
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
