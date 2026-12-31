import { TRPCError } from "@trpc/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { stoppedEmailWords } from "@/lib/vocabulary";
import { addressHashes, addressKeyPrint, hasAddressKey } from "./addressHash";

/**
 * Before an admin saves these addresses: refuses if one of them said "don't email me again", and nothing is saved.
 *
 * Only a courtesy, so nothing else stops the save: no key (a preview has none), an outage, or past the 60 checks an hour
 * each person has. The check before each send is the one that holds. Ask only for someone who may save them, since the
 * answer says something about the address.
 */
export async function refuseStopped(asker: string, given: string[]): Promise<void> {
  const emails = given.filter((e) => e.trim());
  if (emails.length === 0 || !process.env.SUPABASE_SERVICE_ROLE_KEY || !hasAddressKey()) return;
  let stopped: string[];
  try {
    const { data, error } = await createAdminClient().rpc("stopped_emails", { p_asker: asker, p_hashes: addressHashes(emails), p_key_print: addressKeyPrint() });
    if (error?.hint === "lookup_limit") return;
    if (error) throw new Error(`${error.code}: ${error.message}`);
    stopped = data;
  } catch (e) {
    console.error(JSON.stringify({ tag: "query-failed", what: "stopped emails", why: e instanceof Error ? e.message : String(e) }));
    return;
  }
  if (stopped.length > 0) throw new TRPCError({ code: "CONFLICT", message: stoppedEmailWords(emails.length > 1 ? stopped : []) });
}
