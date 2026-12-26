import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { EMAIL_LOGO_PNG } from "./emailLogo";
import { EMAIL_COLORS, EMAIL_CREW_COLORS, inviteEmail, type InviteMail } from "./inviteEmail";

const mail: InviteMail = {
  to: "dad.r@home.test", token: "11111111-1111-4111-8111-111111111111", note: "Come play! We keep score of everything now.",
  personName: "Dad", inviterName: "Linda Russo", crewName: "Mom, Dad & me", crewColor: "orange",
  memberNames: ["Linda Russo", "Zach", "Mom", "Kate"], games: 48, personGames: 12,
};
const LINK = `http://localhost:3000/invite?token=${mail.token}`;
/** What a reader sees: no tags, no styles, entities read. */
const seen = (html: string) =>
  html.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "\n").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
/** Anything a mail app could make a link of, but for the way in and the reader's own address. */
const linkable = (s: string) => s.replaceAll(LINK, "").replaceAll(mail.to, "").match(/\S*(?:[.\u3002]\p{L}{2}|:\/\/|\S@\S)\S*/gu) ?? [];

describe("the invite email", () => {
  it("says what the drawing says", () => {
    const { subject, html, text } = inviteEmail(mail);
    expect(subject).toBe("Linda Russo invited you to Mom, Dad & me");
    const words = seen(html).split("\n").map((l) => l.trim()).filter(Boolean);
    expect(words.slice(1)).toEqual([
      "Joining Mom, Dad & me", "Hey Dad,", "Linda Russo invited you to Mom, Dad & me.",
      "Come play! We keep score of everything now.", "Linda", "Z", "Zach", "M", "Mom", "K", "Kate",
      "48 games played together. Your 12 as Dad come with you.", "Join Mom, Dad & me",
      "Sent to dad.r@home.test. Not expecting this? You can ignore it.",
    ]);
    expect(html.match(/href="[^"]*"/g)).toEqual([`href="${LINK}"`]);
    expect(html).toContain("border-bottom:5px solid #C2410C");
    for (const said of ["Hey Dad,", "Come play!", "Zach, Mom, Kate", "48 games", LINK]) expect(text).toContain(said);
  });

  it("leaves out what there isn't", () => {
    const { html, text } = inviteEmail({ ...mail, note: null, memberNames: ["Linda Russo"], games: 0, personGames: 0 });
    for (const said of [seen(html), text]) expect(said).not.toMatch(/played|come|In it with|null|undefined|false/);
    expect(inviteEmail({ ...mail, games: 1, personGames: 1 }).text).toContain("1 game played together. Your 1 as Dad comes with you.");
  });

  const bait = "Free prize at evil.com";
  it.each(["crewName", "inviterName", "personName", "memberNames", "note"] as const)("has nothing to tap from a bad %s", (field) => {
    for (const bad of [bait, "http://evil.com/x", "www.evil.com", "win@evil.com", "ｅｖｉｌ．ｃｏｍ", "evil.\u200Bcom"]) {
      const { subject, html, text } = inviteEmail({ ...mail, [field]: field === "memberNames" ? ["Linda", bad, `x ${bad}`] : bad });
      for (const part of [subject, seen(html), text]) expect(linkable(part)).toEqual([]);
      expect(html.match(/href="[^"]*"/g)).toEqual([`href="${LINK}"`]);
    }
  });
  it("still says the crew's name", () => {
    const { subject, html, text } = inviteEmail({ ...mail, crewName: bait });
    expect(subject).toBe("Linda Russo invited you to Free prize at evil. com");
    for (const part of [seen(html), text]) expect(part).toContain("Free prize at evil. com");
  });

  it("shows HTML in a name as text, and shortens a long one everywhere", () => {
    const { subject, html, text } = inviteEmail({ ...mail, crewName: `<img src=x onerror="a">${"y".repeat(60)}`, note: "<b>Hi</b>" });
    expect(html).not.toMatch(/<img src=x|<b>/);
    expect(html).toContain("&lt;b&gt;Hi&lt;/b&gt;");
    for (const part of [subject, seen(html), text]) expect(part).not.toContain("y".repeat(40));
  });

  it("carries the logo inside it, reads without it, and loads nothing from anywhere", () => {
    const { html, attachments } = inviteEmail(mail);
    expect(html.match(/<img [^>]*>/g)).toEqual([expect.stringMatching(/^<img src="cid:logo" width="260" alt="Put Me Down For" /)]);
    expect(attachments).toEqual([{ filename: "put-me-down-for.png", content: EMAIL_LOGO_PNG, contentType: "image/png", contentId: "logo" }]);
    const file = readFileSync(resolve(__dirname, "../../docs/design/logo/png/logos/pmdf-wordmark-on-ink-1040.png"));
    expect(file.equals(Buffer.from(EMAIL_LOGO_PNG, "base64"))).toBe(true);
    expect(html.replaceAll(LINK, "")).not.toMatch(/https?:|@import|@font-face|<link|url\(/);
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
