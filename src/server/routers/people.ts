import { z } from "zod";
import { CREW_ROLES, PERSON_STATES, type CrewRole, type InviteSendState, type PersonMark, type PersonState } from "@/lib/storedNames";
import { NO_ACCESS_WORD } from "@/lib/vocabulary";
import { requireAccess, type AccessContext } from "../access";
import { answerOrThrow, changedOrThrow, doneOrThrow } from "../lib/dbRefusal";
import { emailCheck } from "../lib/emailCheck";
import { inviteOne, wouldSend } from "../lib/sendInvites";
import { contains, pageOf, rowsAfter } from "../lib/keyset";
import { maybeRowOrThrow, rowOrThrow, rowsOrThrow } from "../lib/rowOrThrow";
import { refuseStopped } from "../lib/stoppedEmails";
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

/** What a row of Members shows. The name on their login is under it when it isn't their name here. */
const MEMBER = `id, name, state, role, created_at, invited_at,
  account:accounts(id, display_name, avatar_mark, avatar_url), contacts:person_contacts(email, send_state, declined_at)` as const;
interface MemberRow extends Pick<PersonRow, "id" | "name" | "role" | "created_at" | "invited_at"> {
  state: "member" | "pending";
  account: { id: string; display_name: string; avatar_mark: PersonMark | null; avatar_url: string | null } | null;
  contacts: { email: string; send_state: InviteSendState | null; declined_at: string | null }[];
}
/** What `people_waiting` answers (migration 021). */
interface WaitingRow {
  id: string;
  name: string;
  email: string | null;
  by_link: boolean;
  suggested_by: string | null;
  invited_as: string | null;
  asked_at: string;
}

/** What `past_members` answers (migration 021). `games`: the finished ones they played in, wherever they were. */
interface PastRow {
  id: string;
  name: string;
  games: number;
  last_played: string | null;
}
const pastMember = (p: PastRow) => ({ id: p.id, name: p.name, games: p.games, lastPlayed: p.last_played });

/** Which of these names more than one person in the crew has now (#1559). */
async function sharedNames(ctx: AccessContext, crewId: string, names: string[]): Promise<Set<string>> {
  if (names.length === 0) return new Set();
  return new Set(rowsOrThrow<string>(await ctx.supabase.rpc("shared_names", { p_crew_id: crewId, p_names: names }), "names"));
}

/** The address an admin has for someone who hasn't joined. Null for anyone else who asks. */
const contactOf = async (ctx: AccessContext, personId: string) =>
  maybeRowOrThrow(await ctx.supabase.from("person_contacts").select("crew_id, email").eq("person_id", personId).maybeSingle<{ crew_id: string; email: string }>(), "person");

interface CanEmail { id: string; name: string; invited_at: string | null; contacts: { email: string }[] }
/** Everyone invited whose email isn't on its way, didn't fail and wasn't turned down (the two nudges on Members). */
const canEmail = async (ctx: AccessContext, crewId: string) =>
  rowsOrThrow(
    await ctx.supabase.from("people").select("id, name, invited_at, contacts:person_contacts!inner(email)").eq("crew_id", crewId).eq("state", "pending")
      .is("contacts.send_state", null).is("contacts.declined_at", null).order("name").order("id").limit(1000).overrideTypes<CanEmail[], { merge: false }>(),
    "people",
  );
const DAY = 24 * 60 * 60 * 1000;
/** A crew emails an address once a day, so nobody is followed up sooner. */
const hadOne = (p: CanEmail) => !!p.invited_at && Date.now() - new Date(p.invited_at).getTime() > DAY;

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
   * Members, a page at a time: who has joined, by name, then who is invited, by name (CREW_PAGES.md 5h, 3). The first
   * page says who I am in it, up to two admins (with one, a question to an admin names them), and for an admin how many
   * past members there are. What is about an invite
   * is null for anyone but an admin, by the policy on `person_contacts`.
   */
  members: authedProcedure
    .input(z.object({
      crewId: z.uuid(),
      cursor: z.object({ state: z.enum(["member", "pending"]), name: z.string(), id: z.uuid() }).nullish(),
      limit: z.number().int().min(1).max(100).default(50),
    }))
    .query(async ({ ctx, input: { crewId, cursor, limit } }) => {
      const access = await requireAccess(ctx, "crew", crewId, "see");
      const people = ctx.supabase.from("people");
      let query = people.select(MEMBER, cursor ? {} : { count: "exact" }).eq("crew_id", crewId).in("state", ["member", "pending"]);
      if (cursor) {
        const later = rowsAfter("name", "up", { value: cursor.name, id: cursor.id });
        query = cursor.state === "member" ? query.or(`state.eq.pending,and(state.eq.member,or(${later}))`) : query.eq("state", "pending").or(later);
      }
      const [list, mine, admins, past, due] = await Promise.all([
        query.order("state").order("name").order("id").limit(limit + 1).overrideTypes<MemberRow[], { merge: false }>(),
        cursor ? null : ctx.supabase.from("people").select("id").eq("crew_id", crewId).eq("account_id", ctx.user.id).eq("state", "member").maybeSingle<{ id: string }>(),
        cursor ? null : ctx.supabase.from("people").select("id, name").eq("crew_id", crewId).eq("state", "member").eq("role", "admin").order("name").order("id").limit(2),
        cursor || access !== "manage" ? null : ctx.supabase.from("people").select("id", { count: "exact", head: true }).eq("crew_id", crewId).eq("state", "former"),
        cursor || access !== "manage" ? [] : canEmail(ctx, crewId),
      ]);
      if (past) rowsOrThrow({ ...past, data: [] }, "people");
      const rows = rowsOrThrow(list, "people");
      const { page, next } = pageOf(rows, limit, (p) => ({ state: p.state, name: p.name }));
      const shared = await sharedNames(ctx, crewId, page.map((p) => p.name));
      return {
        about: mine && admins && {
          total: list.count ?? page.length,
          meId: maybeRowOrThrow(mine, "person")?.id ?? null,
          admins: rowsOrThrow<{ id: string; name: string }>(admins, "admins"),
          /** Nobody else has joined, so there is no Leave. */
          alone: rows[1]?.state !== "member",
          past: past?.count ?? 0,
          /** For an admin: how many wait for their first invite, and how many had one more than a day ago. */
          ready: due.filter((p) => !p.invited_at).length,
          notYet: due.filter(hadOne).length,
        },
        people: page.map(({ contacts, ...p }) => ({
          ...p,
          email: contacts[0]?.email ?? null,
          sendState: contacts[0]?.send_state ?? null,
          declinedAt: contacts[0]?.declined_at ?? null,
          sameName: shared.has(plain(p.name)),
        })),
        nextCursor: next && { ...next.value, id: next.id },
      };
    }),

  /**
   * Who Send invites is for or, with `follow`, Follow up, for the crew's admins. The first 100, which is what
   * `crewInvites.send` takes: a day's limit is 50. Reading it sends nothing.
   */
  toEmail: authedProcedure.input(z.object({ crewId: z.uuid(), follow: z.boolean() })).query(async ({ ctx, input: { crewId, follow } }) => {
    await requireAccess(ctx, "crew", crewId, "manage");
    return (await canEmail(ctx, crewId)).filter((p) => (follow ? hadOne(p) : !p.invited_at)).slice(0, 100)
      .map((p) => ({ id: p.id, name: p.name, invitedAt: p.invited_at, email: p.contacts[0].email }));
  }),

  /** Who waits for an admin's yes, the oldest first. Anyone but an admin has only the people they suggested, with no email. */
  waiting: authedProcedure
    .input(z.object({ crewId: z.uuid(), cursor: z.object({ value: z.string(), id: z.uuid() }).nullish(), limit: z.number().int().min(1).max(100).default(50) }))
    .query(async ({ ctx, input: { crewId, cursor, limit } }) => {
      if ((await requireAccess(ctx, "crew", crewId, "see")) !== "manage") {
        const me = maybeRowOrThrow(await ctx.supabase.from("people").select("id").eq("crew_id", crewId).eq("account_id", ctx.user.id).eq("state", "member").maybeSingle<{ id: string }>(), "person");
        const rows = !me ? [] : rowsOrThrow<{ id: string; name: string }>(
          await ctx.supabase.from("people").select("id, name").eq("crew_id", crewId).eq("state", "suggested").eq("suggested_by", me.id).order("created_at").order("id").limit(100),
          "people",
        );
        return { people: rows.map(({ id, name }) => ({ id, name, email: null, byLink: false, suggestedBy: null, invitedAs: null })), nextCursor: null };
      }
      const rows = rowsOrThrow<WaitingRow>(
        await ctx.supabase.rpc("people_waiting", { p_crew_id: crewId, p_after_at: cursor?.value ?? null, p_after_id: cursor?.id ?? null, p_limit: limit + 1 }),
        "people",
      );
      const { page, next } = pageOf(rows, limit, (p) => p.asked_at);
      return {
        people: page.map((p) => ({ id: p.id, name: p.name, email: p.email, byLink: p.by_link, suggestedBy: p.suggested_by, invitedAs: p.invited_as })),
        nextCursor: next,
      };
    }),

  /** Who was in the crew, by name, for its admins (CREW_PAGES.md 5f). `called`: only whoever had this name. */
  past: authedProcedure
    .input(z.object({ crewId: z.uuid(), called: name.optional(), cursor: z.object({ value: z.string(), id: z.uuid() }).nullish(), limit: z.number().int().min(1).max(100).default(50) }))
    .query(async ({ ctx, input: { crewId, called, cursor, limit } }) => {
      const rows: PastRow[] = answerOrThrow(
        await ctx.supabase.rpc("past_members", { p_crew_id: crewId, p_name: called ?? null, p_after_name: cursor?.value ?? null, p_after_id: cursor?.id ?? null, p_limit: limit + 1 }),
        "past members",
      );
      const { page, next } = pageOf(rows, limit, (p) => p.name);
      return { people: page.map(pastMember), nextCursor: next };
    }),

  /** Back to invited, as the same person with their games, at the email just typed, which is then emailed. */
  inviteBack: authedProcedure.input(person.extend({ email })).mutation(async ({ ctx, input }) => {
    const { crew_id } = rowOrThrow(
      await ctx.supabase.from("people").select("crew_id").eq("id", input.personId).maybeSingle<{ crew_id: string }>(),
      { code: "FORBIDDEN", message: NO_ACCESS_WORD },
      "person",
    );
    await requireAccess(ctx, "crew", crew_id, "manage");
    await refuseStopped(ctx.user.id, [input.email]);
    doneOrThrow(await ctx.supabase.rpc("invite_past_member", { p_person_id: input.personId, p_email: input.email }), "person");
    return { invite: await inviteOne(ctx, crew_id, input.email) };
  }),

  /**
   * An admin adds someone: saved, and then emailed an invite. `invite`: what came of that, or null when it couldn't be asked.
   * Always a new person: one who was in the crew is `inviteBack`.
   * A second Bill is allowed; `sameName` says there is one, for `MEMBERS_WORD.addedSameName`. They are already added by
   * then, so when that can't be checked it is null and no error.
   */
  add: authedProcedure.input(z.object({ crewId: z.uuid(), name, email })).mutation(async ({ ctx, input }) => {
    await requireAccess(ctx, "crew", input.crewId, "manage");
    await refuseStopped(ctx.user.id, [input.email]);
    const id: string = answerOrThrow(
      await ctx.supabase.rpc("add_person", { p_crew_id: input.crewId, p_name: input.name, p_email: input.email }),
      "person",
    );
    const [shared, invite] = await Promise.all([sharedNames(ctx, input.crewId, [input.name]).catch(() => null), inviteOne(ctx, input.crewId, input.email)]);
    return { id, sameName: shared && shared.size > 0, invite };
  }),

  /** Any member suggests someone; an admin decides. */
  suggest: authedProcedure.input(z.object({ crewId: z.uuid(), name, email })).mutation(async ({ ctx, input }) => {
    const id: string = answerOrThrow(
      await ctx.supabase.rpc("suggest_person", { p_crew_id: input.crewId, p_name: input.name, p_email: input.email }),
      "person",
    );
    return { id };
  }),

  /** `asPast`: a yes makes them that past member again. A yes to a suggestion emails them; someone who asked by the link is in, and gets none. */
  review: authedProcedure.input(person.extend({ approve: z.boolean(), asPast: z.uuid().optional() })).mutation(async ({ ctx, input }) => {
    // Someone who asked from the crew link has no address here, and may be let in whatever they said about emails.
    const suggested = input.approve ? await contactOf(ctx, input.personId) : null;
    if (suggested) await refuseStopped(ctx.user.id, [suggested.email]);
    doneOrThrow(await ctx.supabase.rpc("review_suggested", { p_person_id: input.personId, p_approve: input.approve, p_as_past: input.asPast ?? null }), "person");
    return { invite: suggested && (await inviteOne(ctx, suggested.crew_id, suggested.email)) };
  }),

  /** Your own name in a crew, or anyone's if you are its admin. */
  rename: authedProcedure.input(person.extend({ name })).mutation(async ({ ctx, input }) => {
    changedOrThrow(await ctx.supabase.from("people").update({ name: input.name }, { count: "exact" }).eq("id", input.personId), "person");
  }),

  /** For someone invited, Admin counts once they join with the email that was invited (D47). */
  setRole: authedProcedure.input(person.extend({ role: z.enum(CREW_ROLES) })).mutation(async ({ ctx, input }) => {
    changedOrThrow(await ctx.supabase.from("people").update({ role: input.role }, { count: "exact" }).eq("id", input.personId), "person");
  }),

  /** Ends the invite that went to the old address, and emails the new one. The same address again changes nothing and sends nothing. */
  correctEmail: authedProcedure.input(person.extend({ email })).mutation(async ({ ctx, input }) => {
    const was = await contactOf(ctx, input.personId);
    if (was?.email === input.email.trim().toLowerCase()) return { invite: null };
    if (was) await refuseStopped(ctx.user.id, [input.email]);
    changedOrThrow(
      await ctx.supabase.from("person_contacts").update({ email: input.email }, { count: "exact" }).eq("person_id", input.personId),
      "email",
    );
    return { invite: was && (await inviteOne(ctx, was.crew_id, input.email)) };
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

  /** Does this email have an account, and would an invite to it be emailed? For the crew's admins. */
  checkEmail: authedProcedure.input(z.object({ crewId: z.uuid(), email })).query(async ({ ctx, input }) => {
    await requireAccess(ctx, "crew", input.crewId, "manage");
    return { has: await emailCheck("email_has_account", { p_asker: ctx.user.id, p_crew_id: input.crewId, p_email: input.email }), sends: wouldSend(input.email) };
  }),
});
