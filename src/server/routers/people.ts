import { z } from "zod";
import { createAdminClient } from "@/lib/supabase-admin";
import { CREW_ROLES, PERSON_STATES, type CrewRole, type InviteSendState, type PersonMark, type PersonState } from "@/lib/storedNames";
import { NO_ACCESS_WORD } from "@/lib/vocabulary";
import { requireAccess, type AccessContext } from "../access";
import { answerOrThrow, changedOrThrow, dbRefusal, doneOrThrow } from "../lib/dbRefusal";
import { contains, pageOf, rowsAfter } from "../lib/keyset";
import { rowOrThrow, rowsOrThrow } from "../lib/rowOrThrow";
import { authedProcedure, router } from "../trpc";

/** The people of a crew (P1-10, D46): members, and invited people with a name and an email. */

const name = z.string().trim().min(1).max(80);
/** Any text: the database says what a good address is, once, and refuses a bad one in words. */
const email = z.string().max(320);
const person = z.object({ personId: z.uuid() });

const PERSON = `id, name, state, role, created_at, invited_at, invite_count, suggested_by, left_at,
  account:accounts(id, avatar_mark, avatar_url), contacts:person_contacts(email, send_state)` as const;

interface PersonRow {
  id: string;
  name: string;
  state: PersonState;
  role: CrewRole;
  created_at: string;
  invited_at: string | null;
  invite_count: number;
  suggested_by: string | null;
  left_at: string | null;
  /** The face on their login. Null for someone who hasn't joined. */
  account: { id: string; avatar_mark: PersonMark | null; avatar_url: string | null } | null;
  /** One at most; the API returns a list because the key to it has two columns. */
  contacts: { email: string; send_state: InviteSendState | null }[];
}

/** Compared as `shared_names` compares them. */
const plain = (n: string) => n.trim().toLowerCase();

/** Which of these names more than one person in the crew has now (#1559). */
async function sharedNames(ctx: AccessContext, crewId: string, names: string[]): Promise<Set<string>> {
  if (names.length === 0) return new Set();
  return new Set(rowsOrThrow<string>(await ctx.supabase.rpc("shared_names", { p_crew_id: crewId, p_names: names }), "names"));
}

export const peopleRouter = router({
  /**
   * One state's people by name, a page at a time. `email`, and `sendState` (an invite on its way, or one that
   * failed), are there for the crew's admins and null for everyone else (D16): that is the policy on `person_contacts`, not a filter here. A member's own address is on their
   * login, and nobody sees it.
   *
   * `total` counts everyone in the state who matches, and comes with the first page only. `sameName`: someone else
   * in the crew has this name, so the row shows `sameNameLine` under it.
   */
  list: authedProcedure
    .input(
      z.object({
        crewId: z.uuid(),
        state: z.enum(PERSON_STATES).default("member"),
        cursor: z.object({ name: z.string(), id: z.uuid() }).nullish(),
        search: z.string().trim().max(80).default(""),
        limit: z.number().int().min(1).max(100).default(50),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requireAccess(ctx, "crew", input.crewId, "see");
      let query = ctx.supabase.from("people").select(PERSON, input.cursor ? {} : { count: "exact" })
        .eq("crew_id", input.crewId).eq("state", input.state);
      if (input.search) query = query.ilike("name", contains(input.search));
      if (input.cursor) {
        // `gte` says nothing the `or` doesn't; it is what lets the index start at the cursor.
        query = query.gte("name", input.cursor.name).or(rowsAfter("name", "up", { value: input.cursor.name, id: input.cursor.id }));
      }
      const result = await query.order("name").order("id").limit(input.limit + 1).overrideTypes<PersonRow[], { merge: false }>();
      const rows = rowsOrThrow(result, "people");
      const { page, next } = pageOf(rows, input.limit, (p) => p.name);
      const shared = await sharedNames(ctx, input.crewId, page.map((p) => p.name));
      return {
        total: input.cursor ? null : result.count,
        people: page.map(({ contacts, ...p }) => ({
          ...p,
          email: contacts[0]?.email ?? null,
          sendState: contacts[0]?.send_state ?? null,
          sameName: shared.has(plain(p.name)),
        })),
        nextCursor: next && { name: next.value, id: next.id },
      };
    }),

  /**
   * An admin adds someone: invited, and nothing is sent. A second Bill is allowed; `sameName` says there is one, for
   * `sameNameAddedWords`. They are already added by then, so when that can't be checked it is null and no error.
   */
  add: authedProcedure.input(z.object({ crewId: z.uuid(), name, email })).mutation(async ({ ctx, input }) => {
    const id: string = answerOrThrow(
      await ctx.supabase.rpc("add_person", { p_crew_id: input.crewId, p_name: input.name, p_email: input.email }),
      "person",
    );
    const shared = await sharedNames(ctx, input.crewId, [input.name]).catch(() => null);
    return { id, sameName: shared && shared.size > 0 };
  }),

  /** Any member suggests someone; an admin decides. */
  suggest: authedProcedure.input(z.object({ crewId: z.uuid(), name, email })).mutation(async ({ ctx, input }) => {
    const id: string = answerOrThrow(
      await ctx.supabase.rpc("suggest_person", { p_crew_id: input.crewId, p_name: input.name, p_email: input.email }),
      "person",
    );
    return { id };
  }),

  review: authedProcedure.input(person.extend({ approve: z.boolean() })).mutation(async ({ ctx, input }) => {
    doneOrThrow(await ctx.supabase.rpc("review_suggested", { p_person_id: input.personId, p_approve: input.approve }), "person");
  }),

  /** Your own name in a crew, or anyone's if you are its admin. */
  rename: authedProcedure.input(person.extend({ name })).mutation(async ({ ctx, input }) => {
    changedOrThrow(await ctx.supabase.from("people").update({ name: input.name }, { count: "exact" }).eq("id", input.personId), "person");
  }),

  /** For someone invited, Admin counts once they join with the email that was invited (D47). */
  setRole: authedProcedure.input(person.extend({ role: z.enum(CREW_ROLES) })).mutation(async ({ ctx, input }) => {
    changedOrThrow(await ctx.supabase.from("people").update({ role: input.role }, { count: "exact" }).eq("id", input.personId), "person");
  }),

  /** Ends the invite that went to the old address. */
  correctEmail: authedProcedure.input(person.extend({ email })).mutation(async ({ ctx, input }) => {
    changedOrThrow(
      await ctx.supabase.from("person_contacts").update({ email: input.email }, { count: "exact" }).eq("person_id", input.personId),
      "email",
    );
  }),

  remove: authedProcedure.input(person).mutation(async ({ ctx, input }) => {
    doneOrThrow(await ctx.supabase.rpc("remove_person", { p_person_id: input.personId }), "person");
  }),

  leave: authedProcedure.input(z.object({ crewId: z.uuid() })).mutation(async ({ ctx, input }) => {
    const me = rowOrThrow(
      await ctx.supabase.from("people").select("id").eq("crew_id", input.crewId).eq("account_id", ctx.user.id).maybeSingle(),
      { code: "FORBIDDEN", message: NO_ACCESS_WORD },
      "crew",
    );
    doneOrThrow(await ctx.supabase.rpc("remove_person", { p_person_id: me.id }), "crew");
  }),

  /**
   * Does this email have an account: yes or no, never whose (D37). For the crew's admins, 60 times an hour each.
   *
   * It is a hint beside a field, and adding someone never waits for it. So past the limit, or with no service
   * key (a preview has none), the answer is "unknown" and not an error.
   */
  checkEmail: authedProcedure
    .input(z.object({ crewId: z.uuid(), email }))
    .query(async ({ ctx, input }): Promise<"account" | "none" | "unknown"> => {
      await requireAccess(ctx, "crew", input.crewId, "manage");
      if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return "unknown";
      const { data, error } = await createAdminClient().rpc("email_has_account", {
        p_asker: ctx.user.id,
        p_crew_id: input.crewId,
        p_email: input.email,
      });
      if (error) {
        const refused = dbRefusal(error);
        if (refused) throw refused;
        if (error.hint !== "lookup_limit") console.error(JSON.stringify({ tag: "query-failed", what: "email check", code: error.code }));
        return "unknown";
      }
      return data ? "account" : "none";
    }),
});
