import type { EmailAttachment } from "./email";
import { EMAIL_LOGO_PNG } from "./emailLogo";
import { escapeHtml } from "./escapeHtml";
import type { CrewColor } from "./storedNames";
import { firstNameInEmail, lettersOf, nameInEmail, unlinked } from "./nameInEmail";
import { siteUrl } from "./siteUrl";

/**
 * The invite email (P1-37, D38), as drawn on p-InviteEmail. Faces are initials on the crew's color: mail apps handle
 * drawn ones badly. An email has no stylesheet to share, so the colors here are BRAND_TOKENS.md's own values, held
 * equal to it by the test. Tables, because Outlook lays out nothing else. Mail apps don't load web fonts, so the logo is
 * an image and the words are in the reader's own font. The image comes inside the email: until launch the site is
 * behind Vercel's sign-in, where no mail app could load it (#1782). Blocked, it reads "Put Me Down For".
 *
 * Everything a person typed goes through `nameInEmail` or `unlinked`, then `escapeHtml`.
 */

/** What `invite_to_send` answers (migration 007). */
export interface InviteMail {
  to: string;
  token: string;
  note: string | null;
  personName: string;
  inviterName: string;
  crewName: string;
  crewColor: CrewColor;
  /** Members by name, five at most, the inviter first. */
  memberNames: string[];
  /** Finished games: the crew's, and those this person is in. */
  games: number;
  personGames: number;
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

export function inviteEmail(mail: InviteMail): { subject: string; html: string; text: string; attachments: EmailAttachment[] } {
  const crew = nameInEmail(mail.crewName);
  const inviter = nameInEmail(mail.inviterName);
  const person = nameInEmail(mail.personName);
  const signed = firstNameInEmail(mail.inviterName);
  const others = mail.memberNames.slice(1).map(firstNameInEmail);
  const note = mail.note && unlinked(mail.note);
  const color = EMAIL_CREW_COLORS[mail.crewColor];
  const link = `${siteUrl()}/invite?token=${encodeURIComponent(mail.token)}`;

  const invited = `${inviter} invited you to ${crew}`;
  const played = [
    mail.games > 0 && `${mail.games === 1 ? "1 game" : `${mail.games} games`} played together.`,
    mail.personGames > 0 && `Your ${mail.personGames} as ${person} ${mail.personGames === 1 ? "comes" : "come"} with you.`,
  ].filter(Boolean).join(" ");
  const why = `Sent to ${mail.to}. Not expecting this? You can ignore it.`;

  const text = [
    `Hey ${person},`,
    `${invited}.`,
    note && `${note}\n- ${signed}`,
    others.length > 0 && `In it with ${inviter}: ${others.join(", ")}`,
    played,
    `Join: ${link}`,
    why,
  ].filter(Boolean).join("\n\n");

  const e = escapeHtml;
  const faces = others.map((name) => `<td align="center" valign="top" width="66" style="padding:0 3px">
<div aria-hidden="true" style="width:40px;height:40px;border-radius:50%;background:${color};${line(16, 1, "#FFFFFF", "font-weight:700;line-height:40px;text-align:center")}">${e(lettersOf(name)[0].toUpperCase())}</div>
<div style="${line(12, 1.3, C.quiet, "padding-top:4px")}">${e(name)}</div></td>`).join("");
  const together = others.length === 0 && !played ? "" : `<tr><td style="padding:0 0 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${C.line};border-bottom:1px solid ${C.line}"><tr><td align="center" style="padding:14px 0">
${faces && `<table role="presentation" cellpadding="0" cellspacing="0"><tr>${faces}</tr></table>`}
${played && `<div style="${line(13, 1.35, C.quiet, `text-align:center${faces ? ";padding-top:10px" : ""}`)}">${e(played)}</div>`}
</td></tr></table></td></tr>`;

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
${together}
<tr><td style="padding:0 0 16px"><a href="${e(link)}" style="display:block;background:${C.pen};border-radius:999px;padding:16px 24px;text-align:center;text-decoration:none;${line(16, 1.25, C.ink, "font-weight:700")}">Join ${e(crew)}</a></td></tr>
<tr><td align="center" style="${line(12, 1.3, C.quiet)}">${e(why)}</td></tr>
</table></td></tr></table></td></tr></table></body></html>`;

  return { subject: invited, html, text, attachments: [LOGO] };
}
