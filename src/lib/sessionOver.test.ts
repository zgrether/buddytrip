import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";
import { keepingSession, sessionIsOver } from "./sessionOver";

describe("sessionIsOver", () => {
  it("is only ever a clear answer", () => {
    for (const error of [null, undefined, new TypeError("fetch failed"), { name: "AuthRetryableFetchError", status: 503 }, { name: "AuthUnknownError" }, { name: "AuthRefreshDiscardedError", status: 409 }, { name: "AuthApiError", status: 429, code: "over_request_rate_limit" }]) {
      expect(sessionIsOver(error), JSON.stringify(error)).toBe(false);
    }
  });
});

describe("keepingSession", () => {
  const RENEW = "https://x.supabase.co/auth/v1/token?grant_type=refresh_token";
  const through = async (url: string, answer: Response) => (await keepingSession(async () => answer)(url)).status;
  it("turns a refusal to renew that isn't a clear answer into an outage, and leaves everything else alone", async () => {
    expect(await through(RENEW, Response.json({ code: 429, error_code: "over_request_rate_limit" }, { status: 429 }))).toBe(503);
    expect(await through(RENEW, new Response("<html>Sign in to the hotel's Wi-Fi</html>", { status: 403 }))).toBe(503);
    expect(await through(RENEW, Response.json({ code: 400, error_code: "refresh_token_not_found" }, { status: 400 }))).toBe(400);
    expect(await through(RENEW, Response.json({ code: "refresh_token_not_found" }, { status: 400 }))).toBe(400);
    expect(await through(RENEW, Response.json({}))).toBe(200);
    expect(await through("https://x.supabase.co/auth/v1/otp", Response.json({}, { status: 429 }))).toBe(429);
  });
});

/** What this Supabase's own Auth answers, which the rule rests on. */
describe("Auth's answers", () => {
  const [url, anon, service] = [process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, process.env.SUPABASE_SERVICE_ROLE_KEY!];
  const quiet = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, service, quiet);
  const made: string[] = [];
  afterAll(async () => {
    for (const id of made) await admin.auth.admin.deleteUser(id);
  });
  async function twoBrowsers() {
    const login = { email: `session-over-${crypto.randomUUID().slice(0, 8)}@example.com`, password: crypto.randomUUID() };
    const { data, error } = await admin.auth.admin.createUser({ ...login, email_confirm: true });
    if (error) throw error;
    made.push(data.user.id);
    const signIn = async () => {
      const client = createClient(url, anon, quiet);
      const { data: signed, error: refused } = await client.auth.signInWithPassword(login);
      if (refused) throw refused;
      return { client, token: signed.session.access_token, renewal: signed.session.refresh_token };
    };
    return { id: data.user.id, here: await signIn(), there: await signIn() };
  }
  const over = async ({ token }: { token: string }) => sessionIsOver((await admin.auth.getUser(token)).error);
  const renew = async (refresh_token: string) => {
    const r = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: anon, "content-type": "application/json" }, body: JSON.stringify({ refresh_token }) });
    const body = (await r.json()) as { refresh_token?: string; error_code?: string };
    return body.refresh_token ?? body.error_code!;
  };

  it("signing out here leaves the other browser, and a new password ends the others but not this one", async () => {
    const { here, there } = await twoBrowsers();
    const password = (client: SupabaseClient) => client.auth.updateUser({ password: crypto.randomUUID() });
    expect((await password(here.client)).error).toBeNull();
    expect([await over(here), await over(there)]).toEqual([false, true]);

    const again = await twoBrowsers();
    await again.here.client.auth.signOut({ scope: "local" });
    expect([await over(again.here), await over(again.there)]).toEqual([true, false]);
  });

  it("a ban and a deleted account are clear answers", async () => {
    const { id, here, there } = await twoBrowsers();
    expect(await over(here)).toBe(false);
    await admin.auth.admin.updateUserById(id, { ban_duration: "24h" });
    expect(await over(here)).toBe(true);
    await admin.auth.admin.deleteUser(id);
    expect(await over(there)).toBe(true);
  });

  it("two tabs renewing at once both get the same new session, and so does one whose first answer was lost", async () => {
    const { here } = await twoBrowsers();
    const answers = await Promise.all(Array.from({ length: 5 }, () => renew(here.renewal)));
    expect(new Set(answers).size).toBe(1);
    expect(answers[0]).not.toBe("refresh_token_already_used");
    // Past the ten seconds in which any old one is taken.
    await new Promise((r) => setTimeout(r, 11_000));
    expect(await renew(here.renewal)).toBe(answers[0]);
  });
});
