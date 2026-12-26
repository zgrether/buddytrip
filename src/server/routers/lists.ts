import { z } from "zod";
import {
  COMPETITION_STATUSES,
  GAME_STATUSES,
  type CompetitionKind,
  type CompetitionStatus,
  type GameStatus,
} from "@/lib/storedNames";
import { requireAccess } from "../access";
import { pageOf, rowsAfter } from "../lib/keyset";
import { answerOrThrow } from "../lib/dbRefusal";
import { rowsOrThrow } from "../lib/rowOrThrow";
import { authedProcedure, router } from "../trpc";

/**
 * The lists that grow with the years, a page at a time (P1-22). A crew's people are `people.list`.
 *
 * Who sees which row is the database's answer: a trip or a competition is listed only to its own people, a crew's
 * admins included (D44, D45), so two members can see different lists of the same crew.
 */

const limit = z.number().int().min(1).max(100).default(30);
const day = z.iso.date().nullable();
const after = <V extends z.ZodType>(value: V) => z.object({ value, id: z.uuid() }).nullish();

const GAME = "id, name, game_type_id, status, created_at, started_at, finished_at" as const;
interface GameRow {
  id: string;
  name: string | null;
  game_type_id: string | null;
  status: GameStatus;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}
interface TripGameRow extends GameRow {
  /** Null: Just for fun. */
  competition_id: string | null;
  display_order: number | null;
}
interface TripRow {
  id: string;
  name: string;
  destination: string | null;
  start_date: string | null;
  end_date: string | null;
}
interface CompetitionRow {
  id: string;
  name: string;
  kind: CompetitionKind;
  status: CompetitionStatus;
  trip_id: string | null;
  /** Null: still In planning (D36 (2)). */
  opened_at: string | null;
  starts_on: string | null;
  ends_on: string | null;
}

/** A trip or a competition as an admin who isn't on it sees it (D44). */
interface CrewEventRow {
  kind: "trip" | "competition";
  id: string;
  name: string;
  /** These two are a competition's; null for a trip. */
  competition_kind: CompetitionKind | null;
  status: CompetitionStatus | null;
  starts_on: string | null;
  ends_on: string | null;
  trip_id: string | null;
  organizers: string[];
  /** For a competition on a trip, only the names it holds: the trip's row counts its people. */
  people: number;
  has_results: boolean;
}

export const listsRouter = router({
  /** The crew's own games in one state, newest first. A trip's and a competition's are on theirs. */
  crewGames: authedProcedure
    .input(z.object({ crewId: z.uuid(), status: z.enum(GAME_STATUSES), cursor: after(z.iso.datetime({ offset: true })), limit }))
    .query(async ({ ctx, input }) => {
      await requireAccess(ctx, "crew", input.crewId, "see");
      let query = ctx.supabase.from("games").select(GAME)
        .eq("crew_id", input.crewId).is("trip_id", null).is("competition_id", null).eq("status", input.status);
      // `lte` says nothing the `or` doesn't; it is what lets the index start at the cursor.
      if (input.cursor) query = query.lte("created_at", input.cursor.value).or(rowsAfter("created_at", "down", input.cursor));
      const rows = rowsOrThrow(
        await query.order("created_at", { ascending: false }).order("id").limit(input.limit + 1).overrideTypes<GameRow[], { merge: false }>(),
        "games",
      );
      const { page, next } = pageOf(rows, input.limit, (g) => g.created_at);
      return { games: page, nextCursor: next };
    }),

  /** Every game on a trip, its competition's included, in the order the organizer put them. */
  tripGames: authedProcedure
    .input(z.object({ tripId: z.uuid(), cursor: after(z.number().int().nullable()), limit }))
    .query(async ({ ctx, input }) => {
      await requireAccess(ctx, "trip", input.tripId, "see");
      let query = ctx.supabase.from("games").select(`${GAME}, competition_id, display_order`).eq("trip_id", input.tripId);
      if (input.cursor) query = query.or(rowsAfter("display_order", "up", input.cursor));
      const rows = rowsOrThrow(
        await query.order("display_order").order("id").limit(input.limit + 1).overrideTypes<TripGameRow[], { merge: false }>(),
        "games",
      );
      const { page, next } = pageOf(rows, input.limit, (g) => g.display_order);
      return { games: page, nextCursor: next };
    }),

  /** The crew's trips I am on: the ones without a date, then the latest first. */
  crewTrips: authedProcedure
    .input(z.object({ crewId: z.uuid(), cursor: after(day), limit }))
    .query(async ({ ctx, input }) => {
      await requireAccess(ctx, "crew", input.crewId, "see");
      let query = ctx.supabase.from("trips").select("id, name, destination, start_date, end_date").eq("crew_id", input.crewId);
      if (input.cursor?.value) query = query.lte("start_date", input.cursor.value);
      if (input.cursor) query = query.or(rowsAfter("start_date", "down", input.cursor));
      const rows = rowsOrThrow(
        await query.order("start_date", { ascending: false }).order("id").limit(input.limit + 1).overrideTypes<TripRow[], { merge: false }>(),
        "trips",
      );
      const { page, next } = pageOf(rows, input.limit, (t) => t.start_date);
      return { trips: page, nextCursor: next };
    }),

  /** The crew's competitions I am in, on a trip or not, in one state: the ones without a date, then the latest first. */
  crewCompetitions: authedProcedure
    .input(z.object({ crewId: z.uuid(), status: z.enum(COMPETITION_STATUSES), cursor: after(day), limit }))
    .query(async ({ ctx, input }) => {
      await requireAccess(ctx, "crew", input.crewId, "see");
      let query = ctx.supabase.from("competitions").select("id, name, kind, status, trip_id, opened_at, starts_on, ends_on")
        .eq("crew_id", input.crewId).eq("status", input.status);
      if (input.cursor?.value) query = query.lte("starts_on", input.cursor.value);
      if (input.cursor) query = query.or(rowsAfter("starts_on", "down", input.cursor));
      const rows = rowsOrThrow(
        await query.order("starts_on", { ascending: false }).order("id").limit(input.limit + 1).overrideTypes<CompetitionRow[], { merge: false }>(),
        "competitions",
      );
      const { page, next } = pageOf(rows, input.limit, (c) => c.starts_on);
      return { competitions: page, nextCursor: next };
    }),

  /** Every trip and competition in the crew, for its admins (D44): the ones without a date, then the latest first. */
  crewEvents: authedProcedure
    .input(z.object({ crewId: z.uuid(), cursor: after(day), limit }))
    .query(async ({ ctx, input }) => {
      await requireAccess(ctx, "crew", input.crewId, "manage");
      const rows: CrewEventRow[] = answerOrThrow(
        await ctx.supabase.rpc("crew_events", {
          p_crew_id: input.crewId,
          p_after_on: input.cursor?.value ?? null,
          p_after_id: input.cursor?.id ?? null,
          p_limit: input.limit + 1,
        }),
        "list",
      );
      const { page, next } = pageOf(rows, input.limit, (e) => e.starts_on);
      return { events: page, nextCursor: next };
    }),

  /** Who is in one of them, by name. The function refuses anyone who isn't an admin of its crew. */
  crewEventPeople: authedProcedure
    .input(z.object({ eventId: z.uuid(), cursor: after(z.string()), limit }))
    .query(async ({ ctx, input }) => {
      const rows: { id: string; name: string }[] = answerOrThrow(
        await ctx.supabase.rpc("crew_event_people", {
          p_event_id: input.eventId,
          p_after_name: input.cursor?.value ?? null,
          p_after_id: input.cursor?.id ?? null,
          p_limit: input.limit + 1,
        }),
        "people",
      );
      const { page, next } = pageOf(rows, input.limit, (p) => p.name);
      return { people: page, nextCursor: next };
    }),
});
