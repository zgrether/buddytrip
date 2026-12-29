import type { CrewColor, CrewMark } from "./storedNames";

/** Putting a game with no crew in one (GAME_LOOP.md section 5b). Client-safe. */

export interface SeatFit {
  /** The player whose name was typed. */
  id: string;
  /** Who that is in the crew, when only one person there has the name. */
  personId: string | null;
  /** How many people there have it. */
  people: number;
}
/** One of my crews, for Which crew? */
export interface CrewFit {
  id: string;
  name: string;
  color: CrewColor;
  mark: CrewMark;
  /** Me, in it. */
  myPersonId: string;
  /** Everyone in it, me too. */
  count: number;
  /** The first few besides me. */
  some: string[];
  seats: SeatFit[];
}

/** As `crew_for_game` compares them: capitals and spaces at the ends don't count. */
const plain = (name: string) => name.trim().toLowerCase();

/** Whether any of these names is someone's in the crew. */
export const anyIn = (names: readonly { name: string }[], people: readonly { name: string }[]) => names.some((n) => people.some((p) => plain(p.name) === plain(n.name)));

/** Who each typed name is. Two people with the name, or two names that would be one person, is nobody's guess. */
export function fits(names: readonly { id: string; name: string }[], people: readonly { id: string; name: string }[]): SeatFit[] {
  const count = (list: readonly { name: string }[], name: string) => list.filter((x) => plain(x.name) === plain(name)).length;
  return names.map(({ id, name }) => {
    const same = people.filter((p) => plain(p.name) === plain(name));
    return { id, personId: same.length === 1 && count(names, name) === 1 ? same[0].id : null, people: same.length };
  });
}
