"use client";

import { trpc } from "@/lib/trpc-client";
import { looksLikeEmail } from "@/lib/typedEmail";
import { useSettled } from "./useSettled";

interface Refused { error: { message: string; data?: { code?: string } | null } | null; email?: string }

/**
 * What is known about an email typed for this crew. `refused`: what the server said about the last one it was sent.
 * `mine`: why it can't be this one, when that is known here. `off`: there is nothing to check.
 */
export function useEmailHere(crewId: string, typed: string, refused: Refused, mine?: string | null, off = false) {
  const email = typed.trim();
  const good = looksLikeEmail(email);
  const settled = useSettled(email);
  const check = trpc.people.checkEmail.useQuery({ crewId, email: settled }, { enabled: looksLikeEmail(settled) && !mine && !off, staleTime: Infinity, retry: false });
  const no = refused.error?.data?.code === "CONFLICT" && refused.email === email ? refused.error.message : null;
  const bad = (good && mine) || no || null;
  const says = !bad && !off && good && settled === email && check.data ? check.data : null;
  return {
    email, good: good && !bad, bad, says,
    /** Nobody knows yet whether it would be emailed. */
    checking: !bad && !off && good && (settled !== email || check.isPending),
    /** It isn't about the email. */
    problem: no ? null : refused.error,
  };
}
