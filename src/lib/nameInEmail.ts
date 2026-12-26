/**
 * Names in an email. Mail apps turn anything shaped like an address into a link, in the subject, the HTML and the
 * plain text alike, and escaping doesn't stop them. An invite reaches people who never asked for it, so a crew named
 * "Free prize at evil.com" must not arrive as something to tap. What makes the shape is taken apart in the open, with
 * a space ("evil. com"): an invisible character would do it too, but some apps drop those and spam filters distrust them.
 */

const segments = new Intl.Segmenter("en", { granularity: "grapheme" });
/** As a reader counts them: a family emoji is one. */
export const lettersOf = (s: string) => Array.from(segments.segment(s), (x) => x.segment);

/** The same words with nothing a mail app can link: no web, email or file address, and no dotted number. */
export function unlinked(text: string): string {
  return text
    .normalize("NFKC") // full-width and other lookalike letters, dots and signs become the plain ones
    .replace(/(?<!\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]?)\u200D|(?!\u200D)\p{Cf}/gu, "") // the unseen, but not what joins an emoji
    .replace(/(\p{M}{2})\p{M}+/gu, "$1")
    .replace(/\\+/g, " ") // \\server\share
    .replace(/\/{2,}/g, "/")
    .replace(/([.\u3002])(?=[\p{L}\p{M}]{2}|[\p{L}\p{M}][\p{N}-])/gu, "$1 ") // evil.com. "J.R." has no such ending
    .replace(/\p{Nd}+(?:\.\p{Nd}+){3,}/gu, (ip) => ip.replaceAll(".", ". ")) // 10.0.0.1
    .replace(/(?<=\p{L}):(?=\S)/gu, ": ") // http://, mailto:, tel:
    .replace(/(?<=\S)@(?=\S)/gu, " @ ");
}

/** One line of a name, safe to put in an email and no longer than `max`. A phone number in it goes: phones link those. */
export function nameInEmail(name: string, max = 40): string {
  const line = unlinked(name.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " "))
    .replace(/\+?\p{Nd}(?:[\s().\-\p{Pd}]*\p{Nd}){8,}/gu, "…")
    .replace(/\s+/g, " ")
    .trim();
  if (!line) return "…";
  const letters = lettersOf(line);
  return letters.length <= max ? line : `${letters.slice(0, max - 1).join("").trimEnd()}…`;
}

/** The first word of a name, short enough to sit under a face. */
export const firstNameInEmail = (name: string) => nameInEmail(nameInEmail(name).split(" ")[0], 12);
