import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { assertAffected } from "@/server/lib/assertAffected";
import { maybeRowOrThrow } from "@/server/lib/rowOrThrow";
import { router, authedProcedure } from "../trpc";
import {
  isNotificationKey,
  resolvePrefs,
  type NotificationKey,
  type NotificationPrefs,
} from "@/lib/notificationTypes";
import { pushConfigured } from "../lib/vapid";
import { doneOrThrow } from "../lib/dbRefusal";
import { sendPush } from "../lib/sendPush";

// ── notifications router (Push Phase 2) ─────────────────────────────────────
//
// Subscription lifecycle + per-type preferences.
//
// ── This header used to be wrong on both counts, and it mattered ────────────
// It read: "Does NOT wire any real event — the one `testSend` procedure is
// dev/preview-only and gated so it can never reach a real user in production."
//
// Neither half survived contact with the file. Phase 3 wired real senders
// (`gameFinishNotify`, `chatNotify`). And `testSend` has NO environment gate of
// any kind — it never had one; it is safe in production for a structural
// reason instead, which its own doc comment states correctly: it reads the
// CALLER'S subscriptions and takes no recipient parameter, so there is no path
// by which it reaches anyone else.
//
// The cost of the wrong version was not theoretical. A production
// investigation into silent chat notifications needed exactly this
// procedure — and the header said it could not be used in production, while
// the UI offered no way to call it (zero `test_send` rows had ever been
// written). The diagnostic existed, was safe, and was talked out of use by a
// comment. It is now wired into the notifications modal.
//
// Kept rather than deleted, per CLAUDE.md: the prior claim is evidence, and a
// header asserting the opposite of its own file is worth naming once.

const SubscriptionInput = z.object({
  endpoint: z.string().url().max(2000),
  p256dh: z.string().min(1).max(500),
  auth: z.string().min(1).max(500),
  userAgent: z.string().max(500).optional(),
});

export const notificationsRouter = router({
  /** Is push available at all (VAPID configured)? The client hides the enable
   *  affordance when false so nothing looks broken in an env without keys. */
  status: authedProcedure.query(() => ({ configured: pushConfigured() })),

  /**
   * This browser's pushes go to whoever is signed in on it. Saving the same endpoint twice is one row, and
   * moving one from another login takes the browser's own keys (`register_push`).
   */
  subscribe: authedProcedure
    .input(SubscriptionInput)
    .mutation(async ({ ctx, input }) => {
      doneOrThrow(
        await ctx.supabase.rpc("register_push", {
          p_endpoint: input.endpoint,
          p_p256dh: input.p256dh,
          p_auth: input.auth,
          p_user_agent: input.userAgent,
        }),
        "device",
      );
      return { ok: true };
    }),

  /**
   * Does the server hold a row for THIS endpoint, for THIS caller?
   *
   * The third of the three inputs the toggle needs (permission and the live
   * browser subscription are readable on the client; this one is not). Without
   * it the label can only ever guess, which is what it used to do — it read
   * nothing at all and said "Enable" forever, on every platform.
   *
   * Scoped to the caller's own rows via the RLS client, so this cannot be used
   * to probe whether some other account has registered a given endpoint.
   */
  isRegistered: authedProcedure
    .input(z.object({ endpoint: z.string().url().max(2000) }))
    .query(async ({ ctx, input }) => {
      const { data, error } = await ctx.supabase
        .from("push_subscriptions")
        .select("endpoint")
        .eq("endpoint", input.endpoint)
        .eq("account_id", ctx.user.id)
        .maybeSingle();
      if (error) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: `Failed to read subscription: ${error.message}`,
        });
      }
      return { registered: !!data };
    }),

  /** Remove this device's subscription (the caller's own, by endpoint). */
  unsubscribe: authedProcedure
    .input(z.object({ endpoint: z.string().url().max(2000) }))
    .mutation(async ({ ctx, input }) => {
      // Zero rows is fine: a device that was never saved is already off.
      const { error } = await ctx.supabase
        .from("push_subscriptions")
        .delete()
        .eq("endpoint", input.endpoint)
        .eq("account_id", ctx.user.id);
      if (error) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: `Failed to remove subscription: ${error.message}`,
        });
      }
      return { ok: true };
    }),

  /** Effective on/off for EVERY registry key — stored prefs merged over the
   *  registry defaults (unset keys resolve to their default; no backfill). */
  getPreferences: authedProcedure.query(async ({ ctx }) => {
    const row = maybeRowOrThrow(
      await ctx.supabase.from("account_settings").select("notification_prefs").eq("account_id", ctx.user.id).maybeSingle(),
      "notification settings"
    );
    return resolvePrefs((row?.notification_prefs ?? null) as NotificationPrefs | null);
  }),

  /** Set one type on/off. The key is validated against the registry so a typo
   *  can never be persisted (which would silently desync the send filter). */
  setPreference: authedProcedure
    .input(z.object({ key: z.string(), enabled: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      if (!isNotificationKey(input.key)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Unknown notification type: ${input.key}`,
        });
      }
      const key = input.key as NotificationKey;

      // Read-modify-write the jsonb map (merge, don't clobber other keys).
      //
      // The read THROWS on failure (#1539). Read as `data ?? {}`, a failed read
      // became an empty map, and the write below then saved ONLY this key —
      // erasing every other preference the person had set, so categories they
      // had turned off started pushing again. The one irreversible write in the
      // census: the old values are not recoverable once overwritten.
      const row = maybeRowOrThrow(
        await ctx.supabase
          .from("account_settings")
          .select("notification_prefs")
          .eq("account_id", ctx.user.id)
          .maybeSingle(),
        "notification settings"
      );
      const prefs = { ...((row?.notification_prefs ?? {}) as NotificationPrefs) };
      prefs[key] = input.enabled;

      // #782 — count asserted. Always the caller's OWN row, so zero rows can
      // never be legitimate here; it meant the toggle reported {ok:true} and the
      // preference never saved. Directly adjacent to the push gate #772 wired:
      // a user who turns a category OFF and is told it saved, but wasn't, keeps
      // receiving what they just declined.
      assertAffected(
        await ctx.supabase
          .from("account_settings")
          .update({ notification_prefs: prefs }, { count: "exact" })
          .eq("account_id", ctx.user.id),
        1,
        "save your notification preference"
      );
      return { ok: true };
    }),

  /**
   * Send a test notification to the CALLER's OWN devices — a permanent
   * self-service "is push working?" diagnostic (Zach's ruling). It can only
   * ever reach the caller's own subscriptions, so it's safe to keep enabled in
   * production — there is no path to notify anyone else. Not a domain event;
   * Phase 3 wires those. Bypasses the preference gate so the diagnostic always
   * delivers even if the user has a category toggled off.
   */
  testSend: authedProcedure.mutation(async ({ ctx }) => {
    const result = await sendPush(
      ctx.user.id,
      "game_results",
      {
        title: "BuddyTrip",
        body: "🔔 Test notification — push is working.",
        url: "/dashboard",
        tag: "bt-test",
      },
      {
        bypassPreference: true,
        // Recorded like every other send. A test send that delivers while real
        // triggers appear not to is exactly the comparison an investigation
        // needs, and it is only possible if BOTH leave a row.
        context: { trigger: "test_send" },
      }
    );
    return result;
  }),
});
