import { z } from "zod";
import { CREW_COLORS, CREW_MARKS, CREW_ROLES, type CrewColor, type CrewMark, type CrewRole, type PersonMark, type PersonState } from "@/lib/storedNames";
import { NO_ACCESS_WORD } from "@/lib/vocabulary";
import { requireAccess } from "../access";
import { answerOrThrow, changedOrThrow, doneOrThrow } from "../lib/dbRefusal";
import { rowOrThrow, rowsOrThrow } from "../lib/rowOrThrow";
import { inviteSaved } from "../lib/sendInvites";
import { refuseStopped } from "../lib/stoppedEmails";
import { nudgeWorker } from "../lib/worker";
import { authedProcedure, router } from "../trpc";

/** Crews (P1-09), and what an admin does to one (P3-03, P3-06). Who may, and in what state, is the database's to say. */

const name = z.string().trim().min(1).max(80);
const CREW = "id, name, color, mark, archived_at, deleted_at" as const;

/** As many as the header has room for. */
const FACES = 5;
const FACE = "id, name, state, account:accounts(avatar_mark, avatar_url)" as const;
interface FaceRow {
  id: string;
  name: string;
  state: PersonState;
  account: { avatar_mark: PersonMark | null; avatar_url: string | null } | null;
}

interface Crew {
  id: string;
  name: string;
  color: CrewColor;
  mark: CrewMark;
  archived_at: string | null;
  deleted_at: string | null;
}

const crewOnly = z.object({ crewId: z.uuid() });
/** Archived, deleted, or neither again. The days are the database's own, so what is sent only has to be a day. */
const setState = (change: () => { archived_at?: string | null; deleted_at?: string | null }) =>
  authedProcedure.input(crewOnly).mutation(async ({ ctx, input }) => {
    changedOrThrow(await ctx.supabase.from("crews").update(change(), { count: "exact" }).eq("id", input.crewId), "crew");
  });
const today = () => new Date().toISOString();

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

  /** With who is in it, as its header shows them: me, the members, then the invited, and how many there are. */
  get: authedProcedure.input(z.object({ crewId: z.uuid() })).query(async ({ ctx, input }) => {
    const access = await requireAccess(ctx, "crew", input.crewId, "see");
    const crew = rowOrThrow(
      await ctx.supabase.from("crews").select(CREW).eq("id", input.crewId).maybeSingle<Crew>(),
      { code: "FORBIDDEN", message: NO_ACCESS_WORD },
      "crew",
    );
    const [me, others, asking] = await Promise.all([
      ctx.supabase.from("people").select(FACE).eq("crew_id", input.crewId).eq("account_id", ctx.user.id).eq("state", "member").overrideTypes<FaceRow[], { merge: false }>(),
      ctx.supabase.from("people").select(FACE, { count: "exact" }).eq("crew_id", input.crewId).in("state", ["member", "pending"])
        .order("state").order("name").order("id").limit(FACES).overrideTypes<FaceRow[], { merge: false }>(),
      // Who waits for a yes: as `my_crews` counts them, and only an admin is told. An archived crew's page doesn't show it.
      access === "manage" ? ctx.supabase.from("people").select("id", { count: "exact", head: true }).eq("crew_id", input.crewId).eq("state", "suggested") : null,
    ]);
    if (asking) rowsOrThrow({ ...asking, data: [] }, "people");
    const [mine] = rowsOrThrow(me, "people");
    const rest = rowsOrThrow(others, "people");
    const faces = [...(mine ? [mine] : []), ...rest.filter((p) => p.id !== mine?.id)].slice(0, FACES)
      .map((p) => ({ id: p.id, name: p.name, mark: p.account?.avatar_mark ?? null, photo: p.account?.avatar_url ?? null, pending: p.state === "pending" }));
    // `gone`: nobody can restore it. This refuses one that is, so only the live message says so (`crewChange.ts`).
    return { ...crew, access, gone: false, people: { count: others.count ?? rest.length, waiting: asking?.count ?? 0, faces } };
  }),

  /** Whoever makes a crew is its first admin. Everyone added is emailed an invite. */
  create: authedProcedure
    .input(z.object({
      /** Made on the phone, so one sent twice makes one crew. */
      id: z.uuid().default(() => crypto.randomUUID()),
      name, color: z.enum(CREW_COLORS).default("default"), mark: z.enum(CREW_MARKS).default("pmdf"),
      people: z.array(z.object({ name, email: z.string().trim().max(320), role: z.enum(CREW_ROLES) })).max(200).default([]),
    }))
    .mutation(async ({ ctx, input }) => {
      await refuseStopped(ctx.user.id, input.people.map((p) => p.email));
      const id: string = answerOrThrow(
        await ctx.supabase.rpc("make_crew", { p_crew_id: input.id, p_name: input.name, p_color: input.color, p_mark: input.mark, p_people: input.people }),
        "crew",
      );
      await inviteSaved(ctx, id, input.people.map((p) => p.email));
      return { id };
    }),

  /** Its name, color or icon. Answers with all three as they are now. */
  update: authedProcedure
    .input(
      z.object({ crewId: z.uuid(), name: name.optional(), color: z.enum(CREW_COLORS).optional(), mark: z.enum(CREW_MARKS).optional() })
        .refine((i) => i.name ?? i.color ?? i.mark, "nothing to change"),
    )
    .mutation(async ({ ctx, input: { crewId, ...change } }) =>
      answerOrThrow(
        await ctx.supabase.from("crews").update(change).eq("id", crewId).select("name, color, mark").maybeSingle<Pick<Crew, "name" | "color" | "mark">>(),
        "crew", { code: "FORBIDDEN", message: NO_ACCESS_WORD },
      )),

  archive: setState(() => ({ archived_at: today() })),
  bringBack: setState(() => ({ archived_at: null })),
  /** For 30 days, any admin can restore it. */
  delete: setState(() => ({ deleted_at: today() })),
  /** One that was archived is archived again. */
  restore: setState(() => ({ deleted_at: null })),
  /** Its 30 days end now, and the worker deletes it. */
  deleteNow: authedProcedure.input(crewOnly).mutation(async ({ ctx, input }) => {
    doneOrThrow(await ctx.supabase.rpc("delete_crew_now", { p_crew_id: input.crewId }), "crew");
    await nudgeWorker();
  }),
});
