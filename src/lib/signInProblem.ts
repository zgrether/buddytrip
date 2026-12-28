import { SIGN_IN_PROBLEM } from "./vocabulary";

/** What Supabase answered, as the sign-in page needs to know it. */
export type SignInProblem = keyof typeof SIGN_IN_PROBLEM | { waitSeconds: number };

/** What `may_sign_up` says no with (migration 015). */
const CLOSED = "sign_ups_closed";
const BY_CODE: Record<string, keyof typeof SIGN_IN_PROBLEM> = {
  over_email_send_rate_limit: "noMoreCodes",
  over_request_rate_limit: "tooManyTries",
  // Wrong and expired are one answer: Supabase doesn't say which.
  otp_expired: "wrongCode",
  otp_disabled: "closed",
  signup_disabled: "closed",
  email_provider_disabled: "closed",
  email_address_not_authorized: "cantEmail",
  email_address_invalid: "badEmail",
  validation_failed: "badEmail",
  invalid_credentials: "wrongPassword",
  weak_password: "weakPassword",
  same_password: "samePassword",
  user_already_exists: "hasAccount",
  email_exists: "hasAccount",
  email_not_confirmed: "notConfirmed",
  session_not_found: "linkExpired",
};

export function signInProblem(error: unknown): SignInProblem {
  const { code, message = "", name = "", status, reasons } = (error ?? {}) as { code?: string; message?: string; name?: string; status?: number; reasons?: string[] };
  if (message.includes(CLOSED)) return "closed";
  // The same code covers an address asked for again too soon, and a project that has no emails left this hour.
  const wait = code === "over_email_send_rate_limit" && /after (\d+) second/.exec(message);
  if (wait) return { waitSeconds: Number(wait[1]) };
  if (name === "AuthSessionMissingError") return "linkExpired";
  // Too short is said first: a longer one may be fine.
  if (code === "weak_password" && reasons?.includes("pwned") && !reasons.includes("length")) return "leakedPassword";
  if (code && BY_CODE[code]) return BY_CODE[code];
  return status === 429 ? "tooManyTries" : "failed";
}

/** Why Google sent someone back without a sign-in, for `/login?problem=`. */
export const googleProblem = (description: string | null, code: string | null): "closed" | "google" =>
  description?.includes(CLOSED) || code === "signup_disabled" ? "closed" : "google";
