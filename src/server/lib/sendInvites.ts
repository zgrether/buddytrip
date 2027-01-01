import type { SupabaseClient } from "@supabase/supabase-js";
import { mayEmail, onProduction } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase-admin";
import type { InviteSendResult } from "@/lib/vocabulary";
import { addressHashes, addressKeyPrint, hasAddressKey } from "./addressHash";
import { answerOrThrow } from "./dbRefusal";
import { rowsOrThrow } from "./rowOrThrow";
import { nudgeWorker } from "./worker";

/**
 * Asking for invites to be emailed (P3-07, P3-04; CREW_PAGES.md section 5a). `queue_invites` is called from here and
 * nowhere else, always with the people somebody just saved or ticked: nothing looks for who is pending, so nobody is
 * emailed because of a deploy, a setting or the clock.
 */

interface Asker { supabase: SupabaseClient; user: { id: string } }
interface Contact { person_id: string; email: string }
export interface SendAnswer { personId: string; result: InviteSendResult }

/** Production alone can ask: a preview shares its database, and has no service role key. */
export const canSendHere = () => onProduction() && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
/** Whether an invite to this address would go, as far as can be said before asking. */
export const wouldSend = (address: string) => canSendHere() && mayEmail(address);

/** Queues them, and answers for each. The worker sends them, and only then does someone read as invited. */
export async function queueInvites(crewId: string, asker: string, contacts: Contact[], others: string[] = [], note: string | null = null): Promise<SendAnswer[]> {
  const held = contacts.filter((c) => !mayEmail(c.email)).map((c) => c.person_id);
  const known = hasAddressKey() && { p_hashes: addressHashes(contacts.map((c) => c.email)), p_key_print: addressKeyPrint() };
  const asked: { person_id: string; result: InviteSendResult }[] = answerOrThrow(
    await createAdminClient().rpc("queue_invites", {
      p_asker: asker,
      p_crew_id: crewId,
      p_person_ids: [...contacts.map((c) => c.person_id).filter((id) => !held.includes(id)), ...others],
      p_note: note,
      ...known,
    }),
    "invites",
  );
  if (asked.some((a) => a.result === "queued")) await nudgeWorker();
  return [...asked.map((a) => ({ personId: a.person_id, result: a.result })), ...held.map((personId) => ({ personId, result: "held" as const }))];
}

/**
 * After a save: emails whoever was just saved, found by the addresses in that save. They are saved by now, so this never
 * throws, and a failure leaves them waiting for Send invites. Their own results, or none for what couldn't be asked.
 */
export async function inviteSaved({ supabase, user }: Asker, crewId: string, emails: string[]): Promise<SendAnswer[]> {
  const saved = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (saved.length === 0 || !canSendHere()) return [];
  try {
    const found = rowsOrThrow<Contact & { person: { state: string } }>(
      await supabase.from("person_contacts").select("person_id, email, person:people!inner(state)").eq("crew_id", crewId).eq("person.state", "pending").in("email", saved).overrideTypes<(Contact & { person: { state: string } })[], { merge: false }>(),
      "people",
    );
    // In the order they were added, for when there are more than a day's fifty.
    found.sort((a, b) => saved.indexOf(a.email) - saved.indexOf(b.email));
    return found.length ? await queueInvites(crewId, user.id, found) : [];
  } catch (e) {
    console.error(JSON.stringify({ tag: "query-failed", what: "invites after a save", why: e instanceof Error ? e.message : String(e) }));
    return [];
  }
}

/** The same for one person. Null: it couldn't be asked. */
export const inviteOne = async (ctx: Asker, crewId: string, email: string): Promise<InviteSendResult | null> =>
  (await inviteSaved(ctx, crewId, [email]))[0]?.result ?? null;
