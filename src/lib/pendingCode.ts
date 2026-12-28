/**
 * The address a code was just sent to, kept for this tab: reading the email in another app can make a phone load this
 * page again, and the six boxes have to be there when they come back.
 */
export interface PendingCode {
  email: string;
  at: number;
}
const KEY = "pmdf.code.v1";
/** As long as a code lasts (Supabase's setting, DOMAIN_AND_EMAIL.md). */
const LASTS_MS = 15 * 60_000;

export function readPendingCode(now = Date.now()): PendingCode | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as PendingCode | null;
    return kept?.email && now - kept.at < LASTS_MS ? kept : null;
  } catch {
    return null;
  }
}
export function keepPendingCode(email: string | null, now = Date.now()) {
  try {
    if (email) sessionStorage.setItem(KEY, JSON.stringify({ email, at: now }));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage is off: a reload asks for the email again.
  }
}
