import { createAdminClient } from "@/lib/supabase-admin";
import { dbRefusal } from "./dbRefusal";

export type EmailCheck = "account" | "none" | "unknown";
/**
 * Does this email have an account: yes or no, never whose (D37), and 60 times an hour for each person.
 *
 * It is a hint beside a field, and adding someone never waits for it. So past the limit, or with no service key (a
 * preview has none), the answer is "unknown" and not an error.
 */
export async function emailCheck(ask: "email_has_account" | "email_has_account_for_game" | "email_has_account_for_new_crew", who: { p_asker: string; p_email: string; p_crew_id?: string; p_game_id?: string }): Promise<EmailCheck> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return "unknown";
  const { data, error } = await createAdminClient().rpc(ask, who);
  if (error) {
    const refused = dbRefusal(error);
    if (refused) throw refused;
    if (error.hint !== "lookup_limit") console.error(JSON.stringify({ tag: "query-failed", what: "email check", code: error.code }));
    return "unknown";
  }
  return data ? "account" : "none";
}
