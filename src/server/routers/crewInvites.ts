import { z } from "zod";
import { requireAccess } from "../access";
import { answerOrThrow, doneOrThrow } from "../lib/dbRefusal";
import { maybeRowOrThrow } from "../lib/rowOrThrow";
import { authedProcedure, publicProcedure, router } from "../trpc";

/**
 * Getting into a crew (D28 (4), D38, D45 (4)). A person's invite puts a login on someone already in the crew's
 * list; the crew link asks an admin. Nothing here sends an email. v1's `invites` router goes with the invite page (P3-07).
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

  /** After it was sent. False when the link ended meanwhile, because their email was corrected. */
  markSent: authedProcedure.input(token.extend({ personId: z.uuid() })).mutation(async ({ ctx, input }) => {
    const recorded: boolean = answerOrThrow(
      await ctx.supabase.rpc("invite_sent", { p_person_id: input.personId, p_token: input.token }),
      "invite",
    );
    return { recorded };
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

  /** From the crew link: an admin approves. */
  ask: authedProcedure.input(token).mutation(async ({ ctx, input }) => {
    const personId: string = answerOrThrow(await ctx.supabase.rpc("request_to_join", { p_token: input.token }), "crew link");
    return { personId };
  }),
});

export interface InvitePreview {
  status: "ok" | "not_valid" | "used" | "removed";
  kind: "person" | "crew_link";
  crew_name: string;
  crew_color: string;
  crew_mark: string;
  person_name: string | null;
}

async function endCrewLink(supabase: Parameters<typeof requireAccess>[0]["supabase"], crewId: string) {
  // Zero rows is fine: there was no link to end.
  doneOrThrow(
    await supabase.from("invites").update({ revoked_at: new Date().toISOString() })
      .eq("crew_id", crewId).eq("kind", "crew_link").is("revoked_at", null),
    "crew link",
  );
}
