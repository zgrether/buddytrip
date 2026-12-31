import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// vi.mock is hoisted before imports, so mockSend must be created via vi.hoisted
// to be in scope inside the factory AND accessible in the test bodies.
const { mockSend } = vi.hoisted(() => ({
  mockSend: vi.fn().mockResolvedValue({ data: { id: "ok" }, error: null }),
}));

vi.mock("resend", () => ({
  // Plain constructor function — arrow functions can't be called with `new`.
  Resend: function MockResend() {
    return { emails: { send: mockSend } };
  },
}));

import { mayEmail, sendEmail, sendInvitationBlast } from "./email";

/** Production as it is at launch. Each test takes away what it is about. */
const launched = () => {
  mockSend.mockClear();
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("EMAIL_ONLY_TO", "everyone");
  vi.stubEnv("EMAIL_POSTAL_ADDRESS", "PO Box 12, Town, ST 00000");
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("RESEND_FROM", "Put Me Down For <onboarding@resend.dev>");
};
beforeEach(launched);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
const mail = { to: "Dad@Home.test", subject: "S", html: "<p>H</p>", text: "T" };

describe("the locks", () => {
  it.each(["preview", "development", ""])("sends nothing where VERCEL_ENV is %o, whatever else is set", async (env) => {
    vi.stubEnv("VERCEL_ENV", env);
    vi.stubEnv("NODE_ENV", "production"); // a preview is a production build too
    expect(await sendEmail(mail)).toEqual({ outcome: "held" });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("on Production, sends to the listed addresses alone", async () => {
    vi.stubEnv("EMAIL_ONLY_TO", " zach@home.test, dad@home.test ");
    expect(await sendEmail(mail)).toEqual({ outcome: "sent" });
    expect(await sendEmail({ ...mail, to: "mom@home.test" })).toEqual({ outcome: "held" });
    expect(await sendEmail({ ...mail, to: "d@home.test" })).toEqual({ outcome: "held" });
    expect(mockSend).toHaveBeenCalledOnce();
  });

  it.each(["", " , "])("reaches nobody when the list is %o", (list) => {
    vi.stubEnv("EMAIL_ONLY_TO", list);
    expect(mayEmail(mail.to)).toBe(false);
    expect(mayEmail("")).toBe(false);
  });

  it("doesn't take `everyone` until there is a postal address, and still sends to a listed one", () => {
    vi.stubEnv("EMAIL_POSTAL_ADDRESS", " ");
    expect(mayEmail(mail.to)).toBe(false);
    vi.stubEnv("EMAIL_ONLY_TO", "everyone, dad@home.test");
    expect([mayEmail(mail.to), mayEmail("mom@home.test")]).toEqual([true, false]);
  });

  it("is the only door: nothing else imports the mail service or calls its address", () => {
    const src = resolve(__dirname, "..");
    const doors = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .filter((f) => /["']resend["']|api\.resend\.com|smtp\.resend/.test(readFileSync(join(src, f), "utf8")));
    expect(doors).toEqual([join("lib", "email.ts")]);
  });
});

describe("sending", () => {
  const answers = (name: string, statusCode: number, message = "no") =>
    mockSend.mockResolvedValueOnce({ data: null, error: { name, statusCode, message } });

  it("hands over the email, its key and a time limit", async () => {
    await sendEmail(mail, "invite/1");
    const [payload, options] = mockSend.mock.calls[0];
    expect(payload).toEqual({ from: "Put Me Down For <onboarding@resend.dev>", ...mail });
    expect(options).toEqual({ idempotencyKey: "invite/1", signal: expect.any(AbortSignal) });
  });

  it.each(["RESEND_FROM", "RESEND_API_KEY"])("fails loudly without %s", async (name) => {
    vi.stubEnv(name, "");
    await expect(sendEmail(mail)).rejects.toThrow(`${name} is not set`);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("waits for the next day when the quota is used up, and a minute when it is only busy", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-31T19:00:00Z") });
    answers("daily_quota_exceeded", 429);
    expect(await sendEmail(mail)).toMatchObject({ outcome: "wait", until: new Date("2027-01-01T00:05:00Z") });
    answers("rate_limit_exceeded", 429);
    expect(await sendEmail(mail)).toMatchObject({ outcome: "wait", until: new Date("2026-12-31T19:01:00Z") });
  });

  it.each([400, 422])("is refused for good when the address is no good (%i), and quotes no address", async (status) => {
    answers("validation_error", status, "Invalid `to` field: Dad@Home.test is not allowed");
    expect(await sendEmail(mail)).toEqual({ outcome: "refused", why: "validation_error: Invalid `to` field: [address] is not allowed" });
    answers("validation_error", status, "Invalid to field.");
    expect(await sendEmail(mail)).toMatchObject({ outcome: "refused" });
  });

  it.each([
    ["validation_error", 422, "Invalid `from` field. The email address needs to follow the `email@example.com` format."],
    ["validation_error", 400, "Missing `subject` field."],
    ["validation_error", 403, "You can only send to your own address. Invalid `to` field."],
    ["missing_required_field", 422, "Missing `to` field."],
    ["invalid_attachment", 422, "Invalid `to` field."],
  ])("is our mistake, and goes again, on %s %i: %s", async (name, status, message) => {
    answers(name, status, message);
    await expect(sendEmail(mail)).rejects.toThrow(name);
  });

  it("counts a key it has seen with other words as sent, and throws on the rest to go again", async () => {
    answers("invalid_idempotent_request", 409);
    expect(await sendEmail(mail, "invite/1")).toEqual({ outcome: "sent" });
    answers("internal_server_error", 500);
    await expect(sendEmail(mail)).rejects.toThrow("internal_server_error");
    answers("validation_error", 403, "The home.test domain is not verified");
    await expect(sendEmail(mail)).rejects.toThrow("not verified");
  });
});

describe("the time limit", () => {
  it("reaches the request itself, though the package's type doesn't mention it", async () => {
    const { Resend } = await vi.importActual<typeof import("resend")>("resend");
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    const signal = AbortSignal.timeout(1000);
    await new Resend("re_test").emails.send({ from: "a@home.test", to: "b@home.test", subject: "S", html: "H" }, { idempotencyKey: "k", signal } as object);
    const [, sent] = fetched.mock.calls[0];
    expect(sent?.signal).toBe(signal);
    expect(new Headers(sent?.headers).get("Idempotency-Key")).toBe("k");
    fetched.mockRestore();
  });
});

describe("an image inside the email", () => {
  it("reaches the mail service with the id the HTML shows it by", async () => {
    const { Resend } = await vi.importActual<typeof import("resend")>("resend");
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    const image = { filename: "l.png", content: "aGk=", contentType: "image/png", contentId: "logo" };
    await sendEmail({ ...mail, attachments: [image] });
    await new Resend("re_test").emails.send(mockSend.mock.calls[0][0]);
    expect(JSON.parse(String(fetched.mock.calls[0][1]?.body)).attachments).toMatchObject([
      { filename: "l.png", content: "aGk=", content_type: "image/png", content_id: "logo" },
    ]);
    fetched.mockRestore();
  });
});

// ── The blast's link is chosen PER RECIPIENT ────────────────────────────────
//
// The bug this pins: every blast recipient used to get the raw `/trips/{uuid}`
// URL, so a person with no account met a "Welcome back" sign-in wall instead of
// #988's invite router. The token is also the SECURITY boundary — it is what
// lets a signed-out reader be told the trip's name at all, which is why the fix
// is a capability link and not a talkative `/trips/{uuid}`.
describe("sendInvitationBlast — link selection", () => {
  const base = {
    toEmail: "a@b.com",
    toName: "A",
    ownerName: "Z",
    tripTitle: "BBMI Playground",
    invitationMessage: "Hey come along",
    tripId: "trip-uuid-1",
  };

  // Assert on PATHS, never the origin: `BASE_URL` is resolved at module load
  // from NEXT_PUBLIC_SITE_URL, so stubbing that env inside a test does nothing
  // (the module is already imported). Pinning an origin here would test the
  // harness, not the code.
  function htmlOf() {
    return mockSend.mock.calls[0][0].html as string;
  }

  it("no token (real account) → the raw trip URL, unchanged", async () => {
    await sendInvitationBlast(base);
    const html = htmlOf();
    expect(html).toContain("/trips/trip-uuid-1");
    expect(html).not.toContain("/invite?token=");
    expect(html).toContain("View Trip");
  });

  it("token (no account) → the /invite capability link, never the raw trip URL", async () => {
    await sendInvitationBlast({ ...base, token: "abc123" });
    const html = htmlOf();
    expect(html).toContain("/invite?token=abc123");
    // The raw trip URL must NOT also appear — a second, tokenless link in the
    // same email would hand the recipient the sign-in wall this fixes.
    expect(html).not.toContain("/trips/trip-uuid-1");
  });

  it("the token variant's copy tells a NEW person what to expect", async () => {
    await sendInvitationBlast({ ...base, token: "abc123" });
    const html = htmlOf();
    expect(html).toContain("Join the Trip");
    expect(html).toContain("create your free account");
    // "see what's planned so far" invites a browse; it reads as a lie to
    // someone who must first make an account.
    expect(html).not.toContain("see what");
  });

  it("does not promise the trip IMMEDIATELY — email signup confirms first (#1035)", async () => {
    await sendInvitationBlast({ ...base, token: "abc123" });
    const html = htmlOf();

    /**
     * The bare promise — "create your free account [and|—] you'll land straight
     * on the trip" — is true for Continue with Google (no confirmation) and
     * false for email/password (confirm your address first, several steps).
     *
     * Asserted as the OLD SENTENCE SHAPE rather than as an absence of the
     * phrase "land straight on the trip", because the corrected copy still
     * contains that phrase — it is merely scoped by "once that's done". A
     * `not.toContain("land straight on the trip")` would therefore fail on the
     * FIXED copy while the actual defect (an unqualified promise) went
     * unexpressed. This regex matches the old sentence and cannot match the
     * new one.
     */
    expect(html).not.toMatch(/free account\s*(&mdash;|—)?\s*(and\s+)?you(&apos;|')ll land straight/i);

    // …and the qualifier is actually present, so this can't pass by the
    // sentence having been deleted rather than corrected.
    expect(html).toMatch(/once that(&apos;|')s done/i);
  });

  it("carries the owner's message in BOTH variants", async () => {
    // The reason the token link goes through this builder rather than
    // sendInviteNewUser: that one has a canned body and would silently drop
    // the message the owner actually wrote, for exactly the people being
    // invited for the first time.
    await sendInvitationBlast({ ...base, token: "abc123" });
    expect(htmlOf()).toContain("Hey come along");

    mockSend.mockClear();
    await sendInvitationBlast(base);
    expect(htmlOf()).toContain("Hey come along");
  });

  it("treats an empty-string / null token as no token", async () => {
    // ensureInviteToken returns null when the read fails or RLS refuses the
    // insert; that must degrade to the old link, not emit `?token=`.
    await sendInvitationBlast({ ...base, token: null });
    expect(htmlOf()).toContain("/trips/trip-uuid-1");

    mockSend.mockClear();
    await sendInvitationBlast({ ...base, token: "" });
    expect(htmlOf()).toContain("/trips/trip-uuid-1");
    expect(htmlOf()).not.toContain("?token=");
  });

  it("URL-encodes the token rather than interpolating it raw", async () => {
    await sendInvitationBlast({ ...base, token: "a b&c" });
    expect(htmlOf()).toContain("/invite?token=a%20b%26c");
  });
});
