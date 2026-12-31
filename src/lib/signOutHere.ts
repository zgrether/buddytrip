import { createClient } from "@/lib/supabase";

let leaving = false;
/** Whether the session ending right now is this tab's own Sign out. */
export const isSigningOut = () => leaving;

/**
 * Signs this browser out and no other (Zach, 30 Dec; P3-20). It works without a signal: the session is taken off this
 * browser first, and only then is Auth told, so what Auth answers changes nothing here.
 *
 * Nothing in the app ends every session. Saving a new password does, for every one but the one that saved it, and
 * Supabase does that by itself.
 */
export async function signOutHere(): Promise<void> {
  leaving = true;
  try {
    await createClient().auth.signOut({ scope: "local" });
  } finally {
    leaving = false;
  }
}
