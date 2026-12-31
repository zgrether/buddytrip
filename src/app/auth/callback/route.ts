import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase-server";
import { INVITE } from "@/components/play/paths";
import { safeNextPath } from "@/lib/nextPath";
import { googleProblem } from "@/lib/signInProblem";
import { beyondWelcome, WELCOME } from "@/lib/welcome";

/**
 * Where Google sends people back, and any link in an email. It makes the session and goes to `?next=`, or to /welcome,
 * which saves a free sheet and asks a new account's name. Both kinds of link work:
 *
 *   • `?code=…`               → exchangeCodeForSession()
 *   • `?token_hash=…&type=…`  → verifyOtp()
 *
 * The session's cookies are written onto the redirect. When it doesn't work, the sign-in page says why, and keeps
 * where they were going.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  // `next` is validated same-origin, NOT used raw. `${origin}${next}` below looks
  // safe because it starts from a complete origin, but a value beginning with "@"
  // turns the origin into USERINFO: "https://bbmi.app" + "@evil.example" parses
  // as host=evil.example, user=bbmi.app. The link genuinely starts with the real
  // domain, the victim signs in for real, and the redirect hands them off — an
  // open redirect on an auth callback, i.e. a credential-phishing vector.
  // (Verified: //host and /\host ARE neutralized by the origin prefix; "@" is
  // not.) safeNextPath refuses anything that isn't plainly a rooted relative
  // path, and an invalid value falls through to the normal destination logic
  // rather than being repaired.
  const next = safeNextPath(searchParams.get("next"));

  const signIn = (problem?: "google" | "closed") => {
    // An invite has the same ways in on its own page.
    const invite = beyondWelcome(next);
    if (invite?.startsWith(`${INVITE}?`)) return NextResponse.redirect(`${origin}${invite}${problem ? `&problem=${problem}` : ""}`);
    const query = new URLSearchParams({ ...(problem && { problem }), ...(next && { next }) }).toString();
    return NextResponse.redirect(`${origin}/login${query && `?${query}`}`);
  };

  // They pressed Cancel at Google, or `may_sign_up` said no.
  if (searchParams.has("error")) return signIn(googleProblem(searchParams.get("error_description"), searchParams.get("error_code")));

  const supabase = await createClient();
  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (error) return signIn();
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return signIn("google");
  } else {
    return signIn();
  }
  return NextResponse.redirect(`${origin}${next ?? WELCOME}`);
}
