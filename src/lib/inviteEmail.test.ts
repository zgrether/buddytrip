import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EMAIL_LOGO_PNG } from "./emailLogo";
import { EMAIL_COLORS, EMAIL_CREW_COLORS, inviteEmail, type InviteMail, type StopLinks } from "./inviteEmail";

const mail: InviteMail = {
  to: "dad.r@home.test", token: "11111111-1111-4111-8111-111111111111", note: "Come play! We keep score of everything now.",
  personName: "Dad", inviterName: "Linda Russo", crewName: "Mom, Dad & me", crewColor: "orange",
  played: true,
};
const LINK = `http://localhost:3000/invite?token=${mail.token}`;
const stop: StopLinks = { page: "https://pmdf.test/stop?a=1&s=2", oneClick: "https://pmdf.test/stop/mail?a=1&s=2" };
const HREFS = [`href="${LINK}"`, `href="${stop.page.replace("&", "&amp;")}"`];
/** What a reader sees: no tags, no styles, entities read. */
const seen = (html: string) =>
  html.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "\n").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
/** Anything a mail app could make a link of, but for the way in, the way out and the reader's own address. */
const linkable = (s: string) => s.replaceAll(LINK, "").replaceAll(stop.page, "").replaceAll(mail.to, "").match(/\S*(?:[.\u3002]\p{L}{2}|:\/\/|\S@\S)\S*/gu) ?? [];

afterEach(() => vi.unstubAllEnvs());

describe("the invite email", () => {
  it("says what the drawing says", () => {
    const { subject, html, text } = inviteEmail(mail, stop);
    expect(subject).toBe("Linda Russo invited you to Mom, Dad & me");
    const words = seen(html).split("\n").map((l) => l.trim()).filter(Boolean);
    expect(words.slice(1)).toEqual([
      "Joining Mom, Dad & me", "Hey Dad,", "Linda Russo invited you to Mom, Dad & me.",
      "Come play! We keep score of everything now.", "Linda",
      "Your scores in this crew are kept for you.", "Join Mom, Dad & me",
      "Sent to dad.r@home.test.", "Take me out and don\u2019t email me again",
    ]);
    expect(html.match(/href="[^"]*"/g)).toEqual(HREFS);
    expect(html).toContain("border-bottom:5px solid #C2410C");
    for (const said of ["Hey Dad,", "Come play!", "kept for you", LINK, `Take me out and don\u2019t email me again: ${stop.page}`]) expect(text).toContain(said);
  });

  // RFC 8058: one HTTPS address, and the second header word for word, or mail apps show no Unsubscribe button.
  it("has the two headers of a mail app's own Unsubscribe button", () => {
    expect(inviteEmail(mail, stop).headers).toEqual({ "List-Unsubscribe": `<${stop.oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
  });

  it("leaves out what there isn't", () => {
    const { html, text } = inviteEmail({ ...mail, note: null, played: false }, stop);
    for (const said of [seen(html), text]) expect(said).not.toMatch(/scores|Come|Put Me Down For ·|null|undefined|false/);
  });

  it("names nobody but the inviter and the person, whatever it is handed", () => {
    const { subject, html, text } = inviteEmail({ ...mail, note: null, memberNames: ["Linda Russo", "Kate"], games: 48 } as InviteMail, stop);
    for (const part of [subject, html, text]) expect(part).not.toMatch(/Kate|48 games/);
  });

  it("carries the postal address at the foot once there is one", () => {
    vi.stubEnv("EMAIL_POSTAL_ADDRESS", " PO Box 12, Town, ST 00000 ");
    const { html, text } = inviteEmail(mail, stop);
    for (const part of [seen(html), text]) expect(part.trimEnd()).toMatch(/Put Me Down For · PO Box 12, Town, ST 00000$/);
  });

  const bait = "Free prize at evil.com";
  it.each(["crewName", "inviterName", "personName", "note"] as const)("has nothing to tap from a bad %s", (field) => {
    for (const bad of [bait, "http://evil.com/x", "www.evil.com", "win@evil.com", "ｅｖｉｌ．ｃｏｍ", "evil.\u200Bcom"]) {
      const { subject, html, text } = inviteEmail({ ...mail, [field]: bad }, stop);
      for (const part of [subject, seen(html), text]) expect(linkable(part)).toEqual([]);
      expect(html.match(/href="[^"]*"/g)).toEqual(HREFS);
    }
  });
  it("still says the crew's name", () => {
    const { subject, html, text } = inviteEmail({ ...mail, crewName: bait }, stop);
    expect(subject).toBe("Linda Russo invited you to Free prize at evil. com");
    for (const part of [seen(html), text]) expect(part).toContain("Free prize at evil. com");
  });

  it("shows HTML in a name as text, and shortens a long one everywhere", () => {
    const { subject, html, text } = inviteEmail({ ...mail, crewName: `<img src=x onerror="a">${"y".repeat(60)}`, note: "<b>Hi</b>" }, stop);
    expect(html).not.toMatch(/<img src=x|<b>/);
    expect(html).toContain("&lt;b&gt;Hi&lt;/b&gt;");
    for (const part of [subject, seen(html), text]) expect(part).not.toContain("y".repeat(40));
  });

  it("carries the logo inside it, reads without it, and loads nothing from anywhere", () => {
    const { html, attachments } = inviteEmail(mail, stop);
    expect(html.match(/<img [^>]*>/g)).toEqual([expect.stringMatching(/^<img src="cid:logo" width="260" alt="Put Me Down For" /)]);
    expect(attachments).toEqual([{ filename: "put-me-down-for.png", content: EMAIL_LOGO_PNG, contentType: "image/png", contentId: "logo" }]);
    const file = readFileSync(resolve(__dirname, "../../docs/design/logo/png/logos/pmdf-wordmark-on-ink-1040.png"));
    expect(file.equals(Buffer.from(EMAIL_LOGO_PNG, "base64"))).toBe(true);
    expect(html.replaceAll(LINK, "").replace(HREFS[1], "")).not.toMatch(/https?:|@import|@font-face|<link|url\(/);
    expect(html).not.toMatch(/Archivo|Caveat/);
  });

  it("uses the brand's own colors", () => {
    const tokens = Object.fromEntries(
      [...readFileSync(resolve(__dirname, "../../docs/design/BRAND_TOKENS.md"), "utf8").matchAll(/--color-([\w-]+):\s*(#[0-9A-F]{6});/g)].map((m) => [m[1], m[2]]),
    );
    for (const [name, value] of Object.entries(EMAIL_COLORS)) expect(value, name).toBe(tokens[name]);
    for (const [name, value] of Object.entries(EMAIL_CREW_COLORS)) expect(value, name).toBe(tokens[`crew-${name}`]);
  });
});
