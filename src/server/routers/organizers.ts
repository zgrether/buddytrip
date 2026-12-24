import { TRPCError } from "@trpc/server";
import { z } from "zod";
import type { PersonState } from "@/lib/storedNames";
import { NO_ACCESS_WORD, NOT_ON_IT_WORD } from "@/lib/vocabulary";
import { requireAccess } from "../access";
import { doneOrThrow } from "../lib/dbRefusal";
import { maybeRowOrThrow, rowOrThrow, rowsOrThrow } from "../lib/rowOrThrow";
import { authedProcedure, router } from "../trpc";

/** Who runs one trip, competition or game (D21, D41): whoever started it, and the people they add. */

const TABLES = {
  trip: { table: "trip_organizers", key: "trip_id" },
  competition: { table: "competition_organizers", key: "competition_id" },
  game: { table: "game_organizers", key: "game_id" },
} as const;
const thing = z.object({ kind: z.enum(["trip", "competition", "game"]), id: z.uuid() });
const job = thing.extend({ personId: z.uuid() });

export const organizersRouter = router({
  list: authedProcedure.input(thing).query(async ({ ctx, input }) => {
    await requireAccess(ctx, input.kind, input.id, "see");
    const { table, key } = TABLES[input.kind];
    const rows = rowsOrThrow<{ person_id: string }>(await ctx.supabase.from(table).select("person_id").eq(key, input.id), "organizers");
    return rowsOrThrow<{ id: string; name: string; state: PersonState }>(
      await ctx.supabase.from("people").select("id, name, state").in("id", rows.map((r) => r.person_id)).order("name").order("id"),
      "organizers",
    );
  }),

  /** Someone already on the trip, or in the competition's Who's in. Adding them twice is fine. */
  add: authedProcedure.input(job).mutation(async ({ ctx, input }) => {
    await requireAccess(ctx, input.kind, input.id, "manage");
    if (input.kind === "competition") await requireInCompetition(ctx.supabase, input.id, input.personId);
    const { table, key } = TABLES[input.kind];
    const { error } = await ctx.supabase.from(table).insert({ [key]: input.id, person_id: input.personId });
    if (error?.code === "23505") return;
    if (error?.code === "23503") throw new TRPCError({ code: "CONFLICT", message: NOT_ON_IT_WORD });
    doneOrThrow({ error }, "organizer");
  }),

  /** The last one can't step down (D47). */
  remove: authedProcedure.input(job).mutation(async ({ ctx, input }) => {
    await requireAccess(ctx, input.kind, input.id, "manage");
    const { table, key } = TABLES[input.kind];
    // Zero rows is fine: they already weren't one.
    doneOrThrow(await ctx.supabase.from(table).delete().eq(key, input.id).eq("person_id", input.personId), "organizer");
  }),
});

/** A trip's organizers are held to its people by a key. A competition's people are its trip's, or its own. */
async function requireInCompetition(supabase: Parameters<typeof requireAccess>[0]["supabase"], id: string, personId: string) {
  const { trip_id } = rowOrThrow(
    await supabase.from("competitions").select("trip_id").eq("id", id).maybeSingle(),
    { code: "FORBIDDEN", message: NO_ACCESS_WORD },
    "competition",
  );
  const pool = trip_id
    ? supabase.from("trip_people").select("person_id").eq("trip_id", trip_id).not("invited_at", "is", null)
    : supabase.from("competition_people").select("person_id").eq("competition_id", id);
  if (!maybeRowOrThrow(await pool.eq("person_id", personId).maybeSingle(), "competition")) {
    throw new TRPCError({ code: "CONFLICT", message: NOT_ON_IT_WORD });
  }
}
