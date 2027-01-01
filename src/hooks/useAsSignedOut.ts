import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { isUnauthorizedError, renew } from "@/lib/authExpiry";
import { signOutHere } from "@/lib/signOutHere";

/**
 * For a page that is also for someone signed out, and is drawn on the server (`/invite`): when a button on it is refused
 * because the session is over, the page is read again as it is for someone signed out, at the same address. The signed-out
 * card isn't for these pages, which have ways to sign in of their own.
 *
 * `refused` goes in the mutation's `onError`, which it waits for, so nothing says "try again" first. No answer about the
 * session changes nothing: then trying again is right.
 */
export function useAsSignedOut(before?: () => void) {
  const router = useRouter();
  const [turning, start] = useTransition();
  async function refused(error: unknown) {
    if (!isUnauthorizedError(error) || (await renew()) !== "over") return;
    await signOutHere();
    before?.();
    start(() => router.refresh());
  }
  return { refused, turning };
}
