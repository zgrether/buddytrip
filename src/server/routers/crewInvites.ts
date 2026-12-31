import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { mayEmail, onProduction } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase-admin";
import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { INVITES_NOT_HERE_WORD, type InviteSendResult } from "@/lib/vocabulary";
import { requireAccess } from "../access";
import { addressHashes, addressKeyPrint, hasAddressKey } from "../lib/addressHash";
import { answerOrThrow, doneOrThrow } from "../lib/dbRefusal";
import { maybeRowOrThrow, rowsOrThrow } from "../lib/rowOrThrow";
import { nudgeWorker } from "../lib/worker";
import { authedProcedure, publicProcedure, router } from "../trpc";

/**
 * Getting into a crew (D28 (4), D38, D45 (4)). A person's invite puts a login on someone already in the crew's
 * list; the crew link asks an admin.
 */

const token = z.object({ token: z.uuid() });
const crew = z.object({ crewId: z.uuid() });
const LINK = "token, expires_at, max_uses, uses" as const;
const live = (now = new Date().toISOString()) => `expires_at.is.null,expires_at.gt.${now}`;

export const crewInvitesRouter = router({
  /** The link for one invited person: the one they have, or a new one. */
  forPerson: authedProcedure.input(z.object({ personId: z.uuid() })).mutation(async ({ ctx, input }) => {
    const made: string = answerOrThrow(await ctx.supabase.rpc("person_invite", { p_person_id: input.personId }), "invite");
    return { token: made };
  }),

  /**
   * Asks for invites to be emailed, and answers for each person. The worker sends them, and only then does someone
   * read as invited. Production alone can: a preview shares its database, and has no service role key. With no
   * `EMAIL_HASH_KEY` they are queued all the same, and the worker tries until there is one or gives up.
   */
  send: authedProcedure
    .input(crew.extend({ personIds: z.array(z.uuid()).min(1).max(100), note: z.string().max(5000).nullish() }))
    .mutation(async ({ ctx, input }): Promise<{ personId: string; result: InviteSendResult }[]> => {
      await requireAccess(ctx, "crew", input.crewId, "manage");
      if (!onProduction() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: INVITES_NOT_HERE_WORD });
      }
      const contacts = rowsOrThrow(
        await ctx.supabase.from("person_contacts").select("person_id, email").eq("crew_id", input.crewId).in("person_id", input.personIds),
        "people",
      );
      const held = contacts.filter((c) => !mayEmail(c.email)).map((c) => c.person_id as string);
      const known = hasAddressKey() && { p_hashes: addressHashes(contacts.map((c) => c.email as string)), p_key_print: addressKeyPrint() };
      const asked: { person_id: string; result: InviteSendResult }[] = answerOrThrow(
        await createAdminClient().rpc("queue_invites", {
          p_asker: ctx.user.id,
          p_crew_id: input.crewId,
          p_person_ids: input.personIds.filter((id) => !held.includes(id)),
          p_note: input.note ?? null,
          ...known,
        }),
        "invites",
      );
      if (asked.some((a) => a.result === "queued")) await nudgeWorker();
      return [...asked.map((a) => ({ personId: a.person_id, result: a.result })), ...held.map((personId) => ({ personId, result: "held" as const }))];
    }),

  /** The crew's link, or null when it has none that works. */
  crewLink: authedProcedure.input(crew).query(async ({ ctx, input }) => {
    await requireAccess(ctx, "crew", input.crewId, "manage");
    const link = maybeRowOrThrow(
      await ctx.supabase
        .from("invites").select(LINK)
        .eq("crew_id", input.crewId).eq("kind", "crew_link").is("revoked_at", null).or(live())
        .maybeSingle(),
      "crew link",
    );
    return link && (link.max_uses === null || link.uses < link.max_uses) ? link : null;
  }),

  /** A new link. A crew has one at a time, so this ends the one before it. */
  newCrewLink: authedProcedure
    .input(crew.extend({ expiresInDays: z.number().int().min(1).max(365).nullish(), maxUses: z.number().int().min(1).max(1000).nullish() }))
    .mutation(async ({ ctx, input }) => {
      await requireAccess(ctx, "crew", input.crewId, "manage");
      await endCrewLink(ctx.supabase, input.crewId);
      return answerOrThrow(
        await ctx.supabase
          .from("invites")
          .insert({
            crew_id: input.crewId,
            kind: "crew_link",
            max_uses: input.maxUses ?? null,
            expires_at: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString() : null,
          })
          .select(LINK)
          .single(),
        "crew link",
      );
    }),

  endCrewLink: authedProcedure.input(crew).mutation(async ({ ctx, input }) => {
    await requireAccess(ctx, "crew", input.crewId, "manage");
    await endCrewLink(ctx.supabase, input.crewId);
  }),

  /** What the invite page shows before anyone signs in. Null: no such invite. */
  preview: publicProcedure.input(token).query(async ({ ctx, input }) =>
    maybeRowOrThrow(await ctx.supabase.rpc("invite_preview", { p_token: input.token }).maybeSingle<InvitePreview>(), "invite"),
  ),

  /** The Join tap. */
  accept: authedProcedure.input(token).mutation(async ({ ctx, input }) => {
    const crewId: string = answerOrThrow(await ctx.supabase.rpc("accept_invite", { p_token: input.token }), "invite");
    return { crewId };
  }),

  /**
   * Right after someone typed the code sent to an address. If it's the invited one, that was the Join (Zach, 29 Dec).
   * Null when it's another address, and the page asks "Are you Dad?".
   */
  acceptIfMine: authedProcedure.input(token).mutation(async ({ ctx, input }): Promise<{ crewId: string } | null> => {
    const me = maybeRowOrThrow(await ctx.supabase.rpc("invite_and_me", { p_token: input.token }).maybeSingle<InviteAndMe>(), "invite");
    if (!me?.is_mine || me.in_crew) return null;
    const crewId: string = answerOrThrow(await ctx.supabase.rpc("accept_invite", { p_token: input.token }), "invite");
    return { crewId };
  }),

  /** The cards on Crews: the crews that asked for whoever is signed in, by their confirmed email. */
  waiting: authedProcedure.query(async ({ ctx }) =>
    rowsOrThrow<WaitingInvite>(await ctx.supabase.rpc("my_waiting_invites"), "invites")
      .map((w) => ({ personId: w.person_id, crewId: w.crew_id, name: w.crew_name, color: w.crew_color, mark: w.crew_mark, by: w.inviter_name })),
  ),
  joinWaiting: authedProcedure.input(z.object({ personId: z.uuid() })).mutation(async ({ ctx, input }) => {
    const crewId: string = answerOrThrow(await ctx.supabase.rpc("join_waiting_invite", { p_person_id: input.personId }), "invite");
    return { crewId };
  }),
  /** This crew only. It ends the link, and its admins see that it was turned down. */
  dismiss: authedProcedure.input(z.object({ personId: z.uuid() })).mutation(async ({ ctx, input }) => {
    doneOrThrow(await ctx.supabase.rpc("decline_waiting_invite", { p_person_id: input.personId }), "invite");
  }),

  /** From the crew link: an admin approves. */
  ask: authedProcedure.input(token).mutation(async ({ ctx, input }) => {
    const personId: string = answerOrThrow(await ctx.supabase.rpc("request_to_join", { p_token: input.token }), "crew link");
    return { personId };
  }),
});

interface WaitingInvite {
  person_id: string;
  crew_id: string;
  crew_name: string;
  crew_color: CrewColor;
  crew_mark: CrewMark;
  /** Null once that admin has left. */
  inviter_name: string | null;
}

export interface InvitePreview {
  status: "ok" | "not_valid" | "used" | "removed";
  kind: "person" | "crew_link";
  crew_name: string;
  crew_color: CrewColor;
  crew_mark: CrewMark;
  /** Null for someone signed out. */
  person_name: string | null;
  inviter_name: string | null;
}

/** What `invite_and_me` answers (migration 020). The address comes hidden, "d\u2022\u2022\u2022r@gmail.com". */
export interface InviteAndMe {
  invited_as: string | null;
  is_mine: boolean;
  in_crew: boolean;
  asked: boolean;
  /** Only for someone in the crew. */
  crew_id: string | null;
  my_name: string | null;
}

async function endCrewLink(supabase: Parameters<typeof requireAccess>[0]["supabase"], crewId: string) {
  // Zero rows is fine: there was no link to end.
  doneOrThrow(
    await supabase.from("invites").update({ revoked_at: new Date().toISOString() })
      .eq("crew_id", crewId).eq("kind", "crew_link").is("revoked_at", null),
    "crew link",
  );
}
