import { TRPCError } from "@trpc/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NO_ACCESS_WORD } from "@/lib/vocabulary";
import { maybeRowOrThrow } from "./lib/rowOrThrow";
import { authedProcedure } from "./trpc";

/**
 * What the signed-in person may do with a crew, trip, competition or game (P1-20; section 5 of the spec).
 *
 * The rules live in the database, once: `my_access` answers with the helpers the policies call. Row level
 * security still decides every read and write. Ask here to refuse in words before starting, to tell a screen
 * what to offer, and always before using the service role, which no policy stops.
 *
 * It replaces v1's `middleware.ts`, whose last callers go with the screens of Phases 5 and 6.
 */

export const ACCESS_KINDS = ["crew", "trip", "competition", "game"] as const;
export type AccessKind = (typeof ACCESS_KINDS)[number];
/** `locked`: a competition still In planning, whose tile is all they get. Null: nothing, or no such thing. */
export type Access = "manage" | "see" | "locked" | null;

export interface AccessContext {
  supabase: SupabaseClient;
  /** Answers already asked for in this request; one batch of calls shares them. */
  accessCache?: Map<string, Promise<Access>>;
}

export function accessTo(ctx: AccessContext, kind: AccessKind, id: string): Promise<Access> {
  const key = `${kind}:${id}`;
  const known = ctx.accessCache?.get(key);
  if (known) return known;
  const asked = (async () =>
    maybeRowOrThrow(await ctx.supabase.rpc("my_access", { p_kind: kind, p_id: id }), kind) as Access)();
  ctx.accessCache?.set(key, asked);
  return asked;
}

/** Refuses anyone who can't. The refusal doesn't say whether the thing exists. */
export async function requireAccess(ctx: AccessContext, kind: AccessKind, id: string, need: "see" | "manage"): Promise<Access> {
  const access = await accessTo(ctx, kind, id);
  if (access !== "manage" && !(need === "see" && access === "see")) {
    throw new TRPCError({ code: "FORBIDDEN", message: NO_ACCESS_WORD });
  }
  return access;
}

/**
 * The app's own admin (X9, P1-23): Zach's login, for the admin page. A row in `app_admins`, put there by hand in
 * the SQL editor. No login can write one, and each can read only its own.
 */
export async function isAppAdmin(ctx: { supabase: SupabaseClient; user: { id: string } }): Promise<boolean> {
  const row = maybeRowOrThrow(
    await ctx.supabase.from("app_admins").select("account_id").eq("account_id", ctx.user.id).maybeSingle(),
    "account",
  );
  return row !== null;
}

export const appAdminProcedure = authedProcedure.use(async ({ ctx, next }) => {
  if (!(await isAppAdmin(ctx))) throw new TRPCError({ code: "FORBIDDEN", message: NO_ACCESS_WORD });
  return next();
});
