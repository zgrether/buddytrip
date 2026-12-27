import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { comingUp, currentItems, recentGames, type HomeItem } from "@/lib/home";
import { rowsOrThrow } from "../lib/rowOrThrow";
import { authedProcedure, router } from "../trpc";

/**
 * Home (P1-19): what I am in that is on now, coming up or just finished. Three short reads of my own rows in
 * `home_items`, side by side, whose size doesn't grow with what I have played. The live scores on a card come
 * with the screen (Phase 4).
 */

const OPEN_GAMES = 20;
const EVENTS = 50;
/** Enough to find three different groups in. Someone who only ever plays one game with one group has one row. */
const FINISHED = 20;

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
  game?: { game_type_id: string | null; sheet: string | null; players: Player[] } | null;
}
interface Player {
  person_id: string | null;
  account_id: string | null;
  name: string | null;
  seat: number | null;
  person: { name: string } | null;
  listed: { name: string } | null;
}
const GAME = "game:games(game_type_id, sheet, players:game_players(person_id, account_id, name, seat, person:people(name), listed:competition_names(name)))" as const;

const toItem = (r: Row): HomeItem => ({
  id: r.thing, kind: r.kind, title: r.title, state: r.state, locked: r.locked,
  startsOn: r.starts_on, endsOn: r.ends_on, at: r.sort_at, crew: r.crew, gameTypeId: r.game?.game_type_id ?? null, sheet: r.game?.sheet ?? null,
  players: [...(r.game?.players ?? [])].sort((a, b) => (a.seat ?? Infinity) - (b.seat ?? Infinity)).flatMap((p) => p.person?.name ?? p.listed?.name ?? p.name ?? []),
});
const playersKey = (players: Player[] = []) =>
  JSON.stringify(players.map((p) => p.person_id ?? p.account_id ?? `name:${p.name?.trim().toLowerCase()}`).sort());

/** Live games, and those open for scoring that nobody has scored in yet. One still being set up isn't ready. */
const openGames = (db: SupabaseClient, me: string) =>
  db.from("home_items").select(`${ITEM}, ${GAME}, ready:games()`)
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
  db.from("home_items").select(`${ITEM}, open:crews(), ${GAME}`)
    .eq("account_id", me).eq("kind", "game").eq("state", "complete")
    .is("open.archived_at", null).or("crew_id.is.null,open.not.is.null")
    .order("sort_at", { ascending: false }).order("thing").limit(FINISHED)
    .overrideTypes<Row[], { merge: false }>();

export const homeRouter = router({
  get: authedProcedure.input(z.object({ today: z.iso.date() })).query(async ({ ctx, input: { today } }) => {
    const { supabase, user } = ctx;
    const [open, dated, finished] = await Promise.all([openGames(supabase, user.id), events(supabase, user.id, today), finishedGames(supabase, user.id)]);
    const eventItems = rowsOrThrow(dated, "events").map(toItem);
    return {
      current: currentItems(rowsOrThrow(open, "games").map(toItem), eventItems, today),
      comingUp: comingUp(eventItems, today),
      recent: recentGames(rowsOrThrow(finished, "games").map((r) => ({ ...toItem(r), group: playersKey(r.game?.players) }))),
    };
  }),
});
