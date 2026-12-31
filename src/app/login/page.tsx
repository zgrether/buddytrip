export const dynamic = "force-dynamic";

import { LoginScreen } from "@/components/signed-out/LoginScreen";
import { safeNextPath } from "@/lib/nextPath";

/** `?next=` is where to go once signed in: an expired session (authExpiry.ts), the middleware and a used invite set it. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; problem?: string }> }) {
  const { next, problem } = await searchParams;
  return <LoginScreen next={safeNextPath(next)} problem={problem === "google" || problem === "closed" ? problem : null} />;
}
