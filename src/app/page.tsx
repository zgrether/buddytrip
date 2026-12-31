import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase-server";
import { HomeScreen } from "@/components/play/HomeScreen";
import { PlayFrame } from "@/components/play/PlayFrame";
import { FirstOpen } from "@/components/signed-out/FirstOpen";
import { WelcomeGate } from "@/components/signed-out/WelcomeGate";
import {
  resolveWithTimeout,
  authProbeLine,
  errorKindOf,
  AUTH_TIMEOUT_MS,
  AUTH_SLOW_MS,
} from "@/lib/middlewareAuthTimeout";
import { isSessionCookie, rootRouteDecision } from "@/lib/rootRouteDecision";
import { sessionIsOver } from "@/lib/sessionOver";

/**
 * `/`: Home for someone signed in, and First open for everyone else. It is the installed app's `start_url`, so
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

  const { data, error } = resolved.timedOut ? { data: { user: null }, error: null } : resolved.value;
  const shown = rootRouteDecision({
    answered: !!data.user || sessionIsOver(error),
    hasUser: !!data.user,
    hasSessionCookie: cookieStore.getAll().some((c) => isSessionCookie(c.name)),
  });
  if (shown === "first-open") return <FirstOpen />;
  return (
    <PlayFrame>
      <WelcomeGate />
      <HomeScreen />
    </PlayFrame>
  );
}
