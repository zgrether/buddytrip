import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase-server";
import { MarketingPage } from "@/components/marketing/MarketingPage";
import { HomeScreen } from "@/components/play/HomeScreen";
import { PlayFrame } from "@/components/play/PlayFrame";
import {
  resolveWithTimeout,
  authProbeLine,
  errorKindOf,
  AUTH_TIMEOUT_MS,
  AUTH_SLOW_MS,
} from "@/lib/middlewareAuthTimeout";
import { isSessionCookie, rootRouteDecision } from "@/lib/rootRouteDecision";

/**
 * `/`: Home for someone signed in, and the marketing page for everyone else. It is the installed app's `start_url`, so
 * it answers on the server, and never waits long for auth to do it (#691, #1094).
 */
export default async function RootPage() {
  const supabase = await createClient();
  const cookieStore = await cookies();
  const resolved = await resolveWithTimeout(
    () => supabase.auth.getUser(),
    AUTH_TIMEOUT_MS
  );

  if (resolved.timedOut || resolved.elapsedMs > AUTH_SLOW_MS) {
    console.warn(
      authProbeLine({
        cookieNames: cookieStore.getAll().map((c) => c.name),
        surface: "home",
        pathname: "/",
        method: "GET",
        elapsedMs: resolved.elapsedMs,
        outcome: resolved.timedOut ? resolved.cause : "slow",
        errorKind: resolved.timedOut ? errorKindOf(resolved.error) : undefined,
      })
    );
  }

  const shown = rootRouteDecision({
    timedOut: resolved.timedOut,
    hasUser: resolved.timedOut ? false : !!resolved.value.data.user,
    hasSessionCookie: cookieStore.getAll().some((c) => isSessionCookie(c.name)),
  });
  if (shown === "marketing") return <MarketingPage />;
  return (
    <PlayFrame>
      <HomeScreen />
    </PlayFrame>
  );
}
