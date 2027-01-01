import { sameNameLine, type ListedPerson } from "./sameNameLine";
import { looksLikeEmail } from "./typedEmail";

/** Someone in a crew's list, with the name on their own account once they've joined. */
interface Joined extends ListedPerson {
  id: string;
  name: string;
  account: { display_name: string } | null;
}

const plain = (name: string) => name.trim().toLowerCase();

/** Their name on their own account. Null when it's what the crew calls them, or an address: nobody sees a member's email. */
function accountName({ name, account }: Joined): string | null {
  const own = account?.display_name.trim();
  return own && plain(own) !== plain(name) && !looksLikeEmail(own) ? own : null;
}

/**
 * The line under someone who has joined: the name on their account. Where the crew calls two people the same and that
 * doesn't tell them apart, it says when they were added, too. `people`: everyone the list has so far.
 */
export function accountLine(person: Joined, people: readonly Joined[], now = new Date()): string | null {
  const own = accountName(person);
  const twins = people.filter((p) => p.id !== person.id && plain(p.name) === plain(person.name));
  // Nobody loaded to compare with: the other one is further down the list.
  const apart = twins.length > 0 && twins.every((p) => p.state !== "member" || plain(accountName(p) ?? "") !== plain(own ?? ""));
  return [own, apart ? null : sameNameLine(person, now)].filter(Boolean).join(" \u00b7 ") || null;
}
