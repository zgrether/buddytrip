import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, authedProcedure } from "../trpc";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase-admin";
import { PERSON_MARKS, type PersonMark } from "@/lib/storedNames";
import { answerOrThrow } from "../lib/dbRefusal";
import { rowOrThrow } from "../lib/rowOrThrow";
import { findOrphanBlockers, orphanRefusalMessage } from "../lib/ownerGuard";

/** The signed-in person's own login: a name and a face (P1-25). `avatar_icon` is what today's screens call a mark. */
const ME = "id, name:display_name, avatar_url, avatar_icon:avatar_mark" as const;

interface MeRow {
  id: string;
  name: string;
  avatar_url: string | null;
  avatar_icon: PersonMark | null;
}

/** The address is the login's and no table holds it. */
const withEmail = (ctx: { user: { email?: string | null } }, row: MeRow) => ({ ...row, email: ctx.user.email ?? null });

/** `.single()` makes a write that reached no row an error, so a save that didn't save says so. */
const saveMe = async (
  ctx: { supabase: SupabaseClient; user: { id: string; email?: string | null } },
  change: { display_name?: string; avatar_url?: string | null; avatar_mark?: PersonMark | null },
) =>
  withEmail(
    ctx,
    answerOrThrow(await ctx.supabase.from("accounts").update(change).eq("id", ctx.user.id).select(ME).single<MeRow>(), "profile"),
  );

export const usersRouter = router({
  getMe: authedProcedure.query(async ({ ctx }) =>
    withEmail(
      ctx,
      rowOrThrow(
        await ctx.supabase.from("accounts").select(ME).eq("id", ctx.user.id).maybeSingle<MeRow>(),
        { code: "NOT_FOUND", message: "User profile not found" },
        "profile",
      ),
    ),
  ),

  /** The login's name. What a crew calls someone is that crew's (`people.rename`). */
  updateMe: authedProcedure
    .input(
      z
        .object({ name: z.string().trim().min(1).max(80).optional(), avatar_url: z.url().nullish() })
        .refine((i) => i.name !== undefined || i.avatar_url !== undefined, "nothing to change"),
    )
    .mutation(({ ctx, input }) =>
      saveMe(ctx, {
        ...(input.name !== undefined && { display_name: input.name }),
        ...(input.avatar_url !== undefined && { avatar_url: input.avatar_url }),
      }),
    ),

  /** Null goes back to initials. */
  updateAvatar: authedProcedure
    .input(z.object({ avatarIcon: z.enum(PERSON_MARKS).nullable() }))
    .mutation(({ ctx, input }) => saveMe(ctx, { avatar_mark: input.avatarIcon })),

  // -----------------------------------------------------------------------
  // search — email-exact lookup only (used by invite flow)
  // -----------------------------------------------------------------------
  search: authedProcedure
    .input(
      z.object({
        query: z.string().min(1).max(200),
      })
    )
    .query(async ({ ctx, input }) => {
      const query = input.query.trim().toLowerCase();
      if (!query.includes("@")) return [];

      // The one read of `users` that genuinely crosses trip boundaries: the
      // address may belong to someone the caller shares no trip with, which is
      // the entire reason `users_select` was `USING (true)`. It now goes
      // through `lookup_user_by_email` (migration 133), a definer that answers
      // exactly this question — one row, exact address — so the narrowed
      // policy (migration 134) doesn't have to admit a table scan to serve it.
      const { data, error } = await ctx.supabase.rpc("lookup_user_by_email", {
        p_email: query,
      });

      if (error) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // Same verdict the old `.neq`/`.eq` filters expressed, applied here
      // because the definer deliberately returns the row rather than
      // pre-filtering it: a real account that isn't the caller.
      const row = (data ?? [])[0];
      if (!row || row.is_guest || row.id === ctx.user.id) return [];

      // `email` is echoed from the input it matched on — the definer does not
      // return it (the caller already has it), and `CrewSearchInput` renders
      // `name ?? email`, so the response shape stays byte-identical.
      return [
        {
          id: row.id,
          name: row.name,
          email: query,
          is_guest: row.is_guest,
          avatar_icon: row.avatar_icon,
        },
      ];
    }),

  // -----------------------------------------------------------------------
  // deletionBlockers — trips that would be orphaned if the caller deleted
  // their account, for the UI to state the blocker BEFORE the button is
  // pressed (#957 §4.5). Read-only; the refusal itself is enforced in
  // `deleteMe` below, which is the authoritative check — this is the courtesy
  // on top of it, never a substitute for it.
  // -----------------------------------------------------------------------
  deletionBlockers: authedProcedure.query(async ({ ctx }) => {
    const blockers = await findOrphanBlockers(ctx.supabase, ctx.user.id);
    return {
      blockers,
      message: blockers.length > 0 ? orphanRefusalMessage(blockers) : null,
    };
  }),

  // -----------------------------------------------------------------------
  // deleteMe — permanently delete the CALLER's own account.
  //
  // Deletes the auth.users row via the service-role admin client. The
  // on_auth_user_deleted trigger (migration 025) then CONVERTS the matching
  // public.users row to a placeholder rather than deleting it (migration 130):
  // name "Deleted User", email + avatar nulled, is_guest true. They can never
  // sign in again, and every shared record that references them — scores,
  // match sides, results, expenses and the splits OTHER people owe — keeps
  // resolving. Only rows that are about the person alone (push subscriptions,
  // read receipts) are deleted. Always self — it never accepts an id, so a
  // caller can only ever delete their own account.
  //
  // The old comment here described migration 027's FK fan-out ("the user's
  // expenses + transient rows go"). That was accurate and was the bug:
  // deleting one account removed 2 expenses and the 14 splits owed by 14 other
  // people. Their balances changed because someone else left.
  //
  // #957 — REFUSED when it would orphan a trip. STILL REQUIRED after migration
  // 130, and for a changed reason worth writing down, because the obvious read
  // is that keeping the row makes this guard unnecessary. It does not: the
  // membership row now SURVIVES, so a sole Owner's trip keeps an Owner who is
  // a placeholder and can never sign in. `trips.delete` (Owner-only) is just
  // as unsatisfiable as it was when the row vanished — the orphan mode moved
  // from "zero Owners" to "an Owner nobody can act as", which is the same dead
  // end. The guard is shared with `ghostCrew.remove` — see
  // `server/lib/ownerGuard.ts` for why it lives in application code rather
  // than a DB trigger.
  // -----------------------------------------------------------------------
  deleteMe: authedProcedure.mutation(async ({ ctx }) => {
    const blockers = await findOrphanBlockers(ctx.supabase, ctx.user.id);
    if (blockers.length > 0) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: orphanRefusalMessage(blockers),
      });
    }

    const admin = createAdminClient();
    const { error } = await admin.auth.admin.deleteUser(ctx.user.id);
    if (error) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: `Failed to delete account: ${error.message}`,
      });
    }
    return { ok: true };
  }),

});
