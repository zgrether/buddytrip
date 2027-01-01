import { useAuthUser } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc-client";

const FIVE_MINUTES = 5 * 60_000;

/**
 * The crews that have invited whoever is signed in: the cards on Crews, and the dot on its tab. Nothing says so live, so
 * Crews reads it each time it's opened (`now`), and the tabs when a page is opened and it's five minutes old. A page left
 * open asks nothing.
 */
export function useWaitingInvites(now = false) {
  const user = useAuthUser();
  return trpc.crewInvites.waiting.useQuery(undefined, { enabled: !!user, staleTime: now ? 0 : FIVE_MINUTES });
}
