import { z } from "zod";
import { CREW_COLORS, CREW_MARKS, type CrewColor, type CrewMark, type CrewRole } from "@/lib/storedNames";
import { NO_ACCESS_WORD } from "@/lib/vocabulary";
import { requireAccess } from "../access";
import { answerOrThrow, changedOrThrow } from "../lib/dbRefusal";
import { rowOrThrow, rowsOrThrow } from "../lib/rowOrThrow";
import { authedProcedure, router } from "../trpc";

/** Crews (P1-09). Archiving and deleting one come with their screens (P3-06). */

const name = z.string().trim().min(1).max(80);
const CREW = "id, name, color, mark, archived_at, deleted_at" as const;

interface Crew {
  id: string;
  name: string;
  color: CrewColor;
  mark: CrewMark;
  archived_at: string | null;
  deleted_at: string | null;
}

export const crewsRouter = router({
  /** The crews I am a member of. Not paged: it grows with one person's crews, not with a crew's years. */
  mine: authedProcedure.query(async ({ ctx }) => {
    const rows = rowsOrThrow(
      await ctx.supabase
        .from("people")
        .select(`id, role, crew:crews!inner(${CREW})`)
        .eq("account_id", ctx.user.id)
        .eq("state", "member")
        .order("created_at")
        .overrideTypes<{ id: string; role: CrewRole; crew: Crew }[], { merge: false }>(),
      "crews",
    );
    return rows.map(({ id, role, crew }) => ({ ...crew, myPersonId: id, myRole: role }));
  }),

  get: authedProcedure.input(z.object({ crewId: z.uuid() })).query(async ({ ctx, input }) => {
    const access = await requireAccess(ctx, "crew", input.crewId, "see");
    const crew = rowOrThrow(
      await ctx.supabase.from("crews").select(CREW).eq("id", input.crewId).maybeSingle<Crew>(),
      { code: "FORBIDDEN", message: NO_ACCESS_WORD },
      "crew",
    );
    return { ...crew, access };
  }),

  /** Whoever makes a crew is its first admin. */
  create: authedProcedure
    .input(z.object({ name, color: z.enum(CREW_COLORS).optional(), mark: z.enum(CREW_MARKS).optional() }))
    .mutation(async ({ ctx, input }) => {
      const id: string = answerOrThrow(
        await ctx.supabase.rpc("create_crew", { p_name: input.name, p_color: input.color, p_mark: input.mark }),
        "crew",
      );
      return { id };
    }),

  update: authedProcedure
    .input(
      z.object({ crewId: z.uuid(), name: name.optional(), color: z.enum(CREW_COLORS).optional(), mark: z.enum(CREW_MARKS).optional() })
        .refine((i) => i.name ?? i.color ?? i.mark, "nothing to change"),
    )
    .mutation(async ({ ctx, input: { crewId, ...change } }) => {
      changedOrThrow(await ctx.supabase.from("crews").update(change, { count: "exact" }).eq("id", crewId), "crew");
    }),
});
