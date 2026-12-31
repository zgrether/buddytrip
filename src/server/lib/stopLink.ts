import type { StopLinks } from "@/lib/inviteEmail";
import { siteUrl } from "@/lib/siteUrl";
import { createAdminClient } from "@/lib/supabase-admin";
import { addressKeyPrint, isStopSignature, stopSignature } from "./addressHash";
import { answerOrThrow, doneOrThrow } from "./dbRefusal";

/**
 * "Take me out and don't email me again" (CREW_PAGES.md section 5d). The link holds the hash of the address and our
 * signature, never the address, and it doesn't run out: an old email still has to work. Nothing here looks at who is signed
 * in. The signature is checked before the database is asked anything.
 */
export function stopLinks(hash: string): StopLinks {
  const query = `?a=${hash}&s=${stopSignature(hash)}`;
  return { page: `${siteUrl()}/stop${query}`, oneClick: `${siteUrl()}/stop/mail${query}` };
}

export interface StopLinkParts {
  a: string;
  s: string;
}
const HEX = /^[0-9a-f]{64}$/;

/** The hash in a link we made, or null. Throws where there is no key to tell by. */
export function hashInLink({ a, s }: { a?: unknown; s?: unknown }): string | null {
  if (typeof a !== "string" || typeof s !== "string" || !HEX.test(a) || !HEX.test(s)) return null;
  return isStopSignature(a, s) ? a : null;
}

const about = (hash: string) => ({ p_address_hash: hash, p_key_print: addressKeyPrint() });

/** Changes nothing. */
export const isStopped = async (hash: string): Promise<boolean> =>
  answerOrThrow(await createAdminClient().rpc("invites_stopped", about(hash)), "stopped emails");

/** Pressing it twice is the same as once. */
export async function setStopped(hash: string, stopped: boolean): Promise<void> {
  doneOrThrow(await createAdminClient().rpc(stopped ? "stop_invites" : "allow_invites", about(hash)), "stopped emails");
}
