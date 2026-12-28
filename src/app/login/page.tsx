export const dynamic = "force-dynamic";

import { LoginScreen } from "@/components/signed-out/LoginScreen";
import { safeNextPath } from "@/lib/nextPath";
import { resolveInviteLink } from "@/server/lib/inviteLink";
import { QueryFailedError } from "@/server/lib/rowOrThrow";
import { redirect } from "next/navigation";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; invite?: string; problem?: string }>;
}) {
  const params = await searchParams;

  // `?invite=` — a capability token that supplies CONTEXT: the trip's name, who
  // sent it, and the address to prefill. Resolved here, server-side, rather than
  // passed as query params, for two reasons: the anon client cannot read
  // `invites` at all (RLS), and display copy taken from the URL would be
  // attacker-authored text on an auth screen — "Zach invited you to X, sign in"
  // is a phishing template if anyone can write the X.
  // A failed invite read goes back to the invite page, which says it couldn't
  // load and offers Try again (#1611). Rendering sign-in without the invite's
  // context would lose the trip it was for, and the one place that names the
  // failure is the invite page.
  let invite: Awaited<ReturnType<typeof resolveInviteLink>> = null;
  if (params.invite) {
    let failed = false;
    try {
      invite = await resolveInviteLink(params.invite);
    } catch (e) {
      if (!(e instanceof QueryFailedError)) throw e;
      failed = true;
    }
    if (failed) redirect(`/invite?token=${encodeURIComponent(params.invite)}`);
  }

  // `?next=` — where to go once authed: an expired session (authExpiry.ts), the middleware and an invite set it.
  // Validated same-origin, so an unchecked value never reaches a redirect.
  const next = safeNextPath(params.next) ?? invite?.target.path ?? null;
  const invited = invite && { to: invite.target.resourceName, by: invite.inviterName, email: invite.addressee.email };
  const problem = params.problem === "google" || params.problem === "closed" ? params.problem : null;
  return <LoginScreen next={next} invited={invited} problem={problem} />;
}
