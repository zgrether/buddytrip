import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, authedProcedure } from "../trpc";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase-admin";
import { PERSON_MARKS, type PersonMark } from "@/lib/storedNames";
import { DELETE_ACCOUNT_WORD, needsAdminWords } from "@/lib/vocabulary";
import { answerOrThrow } from "../lib/dbRefusal";
import { rowOrThrow } from "../lib/rowOrThrow";

/** The signed-in person's own login: a name and a face (P1-25). `avatar_icon` is what today's screens call a mark. */
const ME = "id, name:display_name, avatar_url, avatar_icon:avatar_mark, named_at" as const;

interface MeRow {
  id: string;
  name: string;
  avatar_url: string | null;
  avatar_icon: PersonMark | null;
  named_at: string | null;
}

/** The address is the login's and no table holds it. `named` is whether they chose their name: until then it's a guess. */
const withEmail = (ctx: { user: { email?: string | null } }, { named_at, ...row }: MeRow) => ({ ...row, named: !!named_at, email: ctx.user.email ?? null });

/** `.single()` makes a write that reached no row an error, so a save that didn't save says so. */
const saveMe = async (
  ctx: { supabase: SupabaseClient; user: { id: string; email?: string | null } },
  change: { display_name?: string; avatar_url?: string | null; avatar_mark?: PersonMark | null },
) =>
  withEmail(
    ctx,
    answerOrThrow(await ctx.supabase.from("accounts").update(change).eq("id", ctx.user.id).select(ME).single<MeRow>(), "profile"),
  );

interface NamedCrew {
  id: string;
  name: string;
}
/** `my_deletion()`, migration 004. */
interface DeletionPreview {
  needsAdmin: NamedCrew[];
  crewsGo: NamedCrew[];
  gamesGo: number;
}
const deletionPreview = async (supabase: SupabaseClient): Promise<DeletionPreview> =>
  answerOrThrow(await supabase.rpc("my_deletion"), "account");

const refuseOnlyAdmin = ({ needsAdmin }: DeletionPreview) => {
  if (needsAdmin.length > 0) throw new TRPCError({ code: "CONFLICT", message: needsAdminWords(needsAdmin.map((c) => c.name)) });
};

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

  /** Before deleting: the crews that need another admin first, and what goes with the account (D50). */
  deletionPreview: authedProcedure.query(({ ctx }) => deletionPreview(ctx.supabase)),

  /**
   * Deletes the caller's own login; it takes no id. The database does the rest as the login goes (migration 004).
   * It refuses a crew's only admin, but Supabase's admin API drops the reason, so that is asked first, and again
   * after a failure in case it became true in between.
   */
  deleteMe: authedProcedure.mutation(async ({ ctx }) => {
    refuseOnlyAdmin(await deletionPreview(ctx.supabase));
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new TRPCError({ code: "PRECONDITION_FAILED", message: DELETE_ACCOUNT_WORD.notHere });
    const { error } = await createAdminClient().auth.admin.deleteUser(ctx.user.id);
    if (error) {
      console.error(JSON.stringify({ tag: "query-failed", what: "account deletion", code: error.code, status: error.status }));
      refuseOnlyAdmin(await deletionPreview(ctx.supabase));
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: DELETE_ACCOUNT_WORD.failed });
    }
    return { ok: true };
  }),
});
