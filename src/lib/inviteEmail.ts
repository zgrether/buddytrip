import { postalAddress, type Email, type EmailAttachment } from "./email";
import { EMAIL_LOGO_PNG } from "./emailLogo";
import { escapeHtml } from "./escapeHtml";
import type { CrewColor } from "./storedNames";
import { firstNameInEmail, nameInEmail, unlinked } from "./nameInEmail";
import { siteUrl } from "./siteUrl";

/**
 * The invite email (P1-37, D38), as drawn on p3-InviteEmail and p3-InviteFollowUp. It names the inviter, the crew and
 * the person, and nobody else: a typo would send any other name to a stranger. An email has no stylesheet to share, so the colors here are BRAND_TOKENS.md's own values, held
 * equal to it by the test. Tables, because Outlook lays out nothing else. Mail apps don't load web fonts, so the logo is
 * an image and the words are in the reader's own font. The image comes inside the email: until launch the site is
 * behind Vercel's sign-in, where no mail app could load it (#1782). Blocked, it reads "Put Me Down For".
 *
 * The foot's link says what it's for, since it stops crew invites and nothing else (Zach, 31 Dec). It opens the stop
 * page, which asks first. A mail app's own Unsubscribe button posts to the other address, and that stops at once (RFC 8058: one HTTPS address, and the second header word for word).
 *
 * Everything a person typed goes through `nameInEmail` or `unlinked`, then `escapeHtml`.
 */

/** What `invite_to_send` answers (migration 019). */
export interface InviteMail {
  to: string;
  token: string;
  note: string | null;
  personName: string;
  inviterName: string;
  crewName: string;
  crewColor: CrewColor;
  /** They are in a finished game of the crew. */
  played: boolean;
}

/** The person's own two addresses for "don't email me again" (`stopLinks`). */
export interface StopLinks {
  page: string;
  oneClick: string;
}

export const EMAIL_COLORS = { ink: "#10121F", paper: "#F4F3EE", pen: "#2DD4BF", page: "#E8EAEF", card: "#FFFFFF", line: "#CDD2DB", quiet: "#4B4D5C" } as const;
export const EMAIL_CREW_COLORS: Record<CrewColor, string> = {
  red: "#C8102E", orange: "#C2410C", ochre: "#A16207", lime: "#4D7C0F", green: "#167F2F", blue: "#2A62F0", purple: "#8B3DFF",
  pink: "#C2185B", default: "#0F766E",
};

const LOGO: EmailAttachment = { filename: "put-me-down-for.png", content: EMAIL_LOGO_PNG, contentType: "image/png", contentId: "logo" };

const FACE = "font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif";
const C = EMAIL_COLORS;
const line = (size: number, height: number, color: string, more = "") => `${FACE};font-size:${size}px;line-height:${height};color:${color};${more}`;

export function inviteEmail(mail: InviteMail, stop: StopLinks): Required<Pick<Email, "subject" | "html" | "text" | "attachments" | "headers">> {
  const crew = nameInEmail(mail.crewName);
  const inviter = nameInEmail(mail.inviterName);
  const person = nameInEmail(mail.personName);
  const signed = firstNameInEmail(mail.inviterName);
  const note = mail.note && unlinked(mail.note);
  const color = EMAIL_CREW_COLORS[mail.crewColor];
  const link = `${siteUrl()}/invite?token=${encodeURIComponent(mail.token)}`;

  const invited = `${inviter} invited you to ${crew}`;
  const kept = mail.played && "Your scores in this crew are kept for you.";
  const sentTo = `Sent to ${mail.to}`;
  const unsubscribe = "Unsubscribe from crew invites";
  const postal = postalAddress();
  const from = postal && `Put Me Down For · ${postal}`;

  const text = [
    `Hey ${person},`,
    `${invited}.`,
    note && `${note}\n- ${signed}`,
    kept,
    `Join: ${link}`,
    `${sentTo}\n${unsubscribe}: ${stop.page}`,
    from,
  ].filter(Boolean).join("\n\n");

  const e = escapeHtml;
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no"><title>${e(invited)}</title></head>
<body style="margin:0;padding:0;background:${C.page}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page}"><tr><td align="center" style="padding:14px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:${C.card};border:1px solid ${C.line};border-radius:14px;border-collapse:separate;overflow:hidden">
<tr><td align="center" style="background:${C.ink};border-bottom:5px solid ${color};padding:24px 20px 20px">
<img src="cid:${LOGO.contentId}" width="260" alt="Put Me Down For" style="display:block;margin:0 auto;border:0;width:260px;max-width:100%;height:auto;${line(20, 1.3, C.paper, "font-weight:700")}">
<div style="${line(18, 1.3, C.pen, "font-weight:700;padding-top:12px")}">Joining ${e(crew)}</div>
</td></tr>
<tr><td style="padding:20px 18px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="${line(15, 1.45, C.ink, "padding:0 0 16px")}">Hey ${e(person)},</td></tr>
<tr><td style="${line(16, 1.3, C.ink, "font-weight:700;padding:0 0 16px")}">${e(invited)}.</td></tr>
${note ? `<tr><td style="padding:0 0 16px"><div style="border-left:3px solid ${color};padding:2px 0 2px 12px">
<div style="${line(15, 1.45, C.ink, "font-style:italic")}">${e(note).replace(/\r?\n/g, "<br>")}</div>
<div style="${line(13, 1.35, C.quiet, "padding-top:4px")}">${e(signed)}</div></div></td></tr>` : ""}
${kept ? `<tr><td style="${line(15, 1.45, C.ink, "padding:0 0 16px")}">${e(kept)}</td></tr>` : ""}
<tr><td style="padding:0 0 16px"><a href="${e(link)}" style="display:block;background:${C.pen};border-radius:999px;padding:16px 24px;text-align:center;text-decoration:none;${line(16, 1.25, C.ink, "font-weight:700")}">Join ${e(crew)}</a></td></tr>
<tr><td align="center" style="${line(12, 1.3, C.quiet, `border-top:1px solid ${C.line};padding-top:14px`)}">${e(sentTo)}<br><a href="${e(stop.page)}" style="display:inline-block;padding:8px 12px;color:${C.quiet};font-weight:700;text-decoration:underline">${e(unsubscribe)}</a></td></tr>
${from ? `<tr><td align="center" style="${line(12, 1.3, C.quiet, "padding-top:8px")}">${e(from)}</td></tr>` : ""}
</table></td></tr></table></td></tr></table></body></html>`;

  return { subject: invited, html, text, attachments: [LOGO], headers: {
    "List-Unsubscribe": `<${stop.oneClick}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  } };
}
