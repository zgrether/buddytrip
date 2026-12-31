import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The keyed hash of an email address (P3-07; CREW_PAGES.md section 5d). "Don't email me again" is kept by it, so the
 * database holds no address and can't be checked against a list of them. Only our server has the key. It throws where
 * there is none, and the send waits in the queue like any other outage.
 *
 * What is made here can never change: a stop is found only by the same hash.
 */
const made = (what: string): string => createHmac("sha256", addressKey()).update(what).digest("hex");

export const hasAddressKey = () => !!process.env.EMAIL_HASH_KEY;

function addressKey(): Buffer {
  const key = process.env.EMAIL_HASH_KEY?.trim();
  if (!key) throw new Error("EMAIL_HASH_KEY is not set");
  // The database remembers the first key it sees, so half of one, pasted by mistake, must not get that far.
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new Error("EMAIL_HASH_KEY is not 64 hex characters");
  return Buffer.from(key, "hex");
}

/** As the database stores one: no spaces around it, and small letters. */
export const addressHash = (email: string) => made(`address:${email.trim().toLowerCase()}`);

/** Which key it is, for the database to compare. It can't be turned back into the key. */
export const addressKeyPrint = () => made("key");

/** What shows that a stop link is one we made: anyone who had read the stop list could write the hash alone. */
export const stopSignature = (hash: string) => made(`stop:${hash}`);
export const isStopSignature = (hash: string, signature: string) => {
  const [ours, theirs] = [Buffer.from(stopSignature(hash)), Buffer.from(signature)];
  return ours.length === theirs.length && timingSafeEqual(ours, theirs);
};

/** `{address: hash}`, as `queue_invites` and `stopped_emails` take them. */
export const addressHashes = (emails: string[]): Record<string, string> => Object.fromEntries(emails.map((e) => [e, addressHash(e)]));
