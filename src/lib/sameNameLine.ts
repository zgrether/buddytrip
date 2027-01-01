import { formatDate } from "./dates";
import type { PersonState } from "./storedNames";
import { PERSON_DATE_WORD } from "./vocabulary";

/** Someone from `people.list`. */
export interface ListedPerson {
  sameName: boolean;
  state: PersonState;
  created_at: string;
  invited_at: string | null;
  /** Null for a member, and for a reader who isn't an admin. */
  email: string | null;
}

/**
 * The line under a name that someone else in the crew has too: "invited Dec 17", and the email for an admin (#1559).
 * Null when the name is theirs alone. Call it in the browser, so the day is the reader's.
 */
export function sameNameLine(person: ListedPerson, now = new Date()): string | null {
  if (!person.sameName) return null;
  const [word, on] =
    person.state === "suggested"
      ? [PERSON_DATE_WORD.suggested, person.created_at]
      : person.state === "pending" && person.invited_at
        ? [PERSON_DATE_WORD.invited, person.invited_at]
        : [PERSON_DATE_WORD.added, person.created_at];
  const thisYear = new Date(on).getFullYear() === now.getFullYear();
  const date = formatDate(on, { month: "short", day: "numeric", ...(!thisYear && { year: "numeric" }) });
  return [`${word} ${date}`, person.email].filter(Boolean).join(" · ");
}
