import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/router";
import { CREWS_WORD, dayWords, GAME_STATE_WORD, GOLF_WORD, nameList, whoWonWords } from "./vocabulary";

/** What a crew's History says of a finished game (CREW_PAGES.md section 4a, 7 and 8). */

export type CrewGame = inferRouterOutputs<AppRouter>["crewPage"]["history"]["games"][number];

/** A crew of up to this many has a column each, the invited counted. A bigger one has rows. */
export const COLUMNS = 4;

/** A round of stroke play names no winner here, as in Stats. */
const names = (game: CrewGame) => game.gameTypeId !== "gtt_stroke_play" && game.winners.length > 0;

/** "Bill won", "Zach and Mom won 3&2", and for stroke play "18 holes \u00b7 Tony, Zach, Bill, Ray". */
export const rowLine = (game: CrewGame): string => {
  if (names(game)) return game.correctionsOpen ? "" : whoWonWords(game);
  return [game.holes ? GOLF_WORD.holes(game.holes) : "", nameList(game.players.map((p) => p.name))].filter(Boolean).join(" \u00b7 ");
};

/** What a screen reader hears in place of the columns. */
export const spokenLine = (game: CrewGame): string => (game.correctionsOpen ? GAME_STATE_WORD.inReview : rowLine(game));

/** The winners, saying who was a guest: only a name on that game. Someone who has left the crew isn't one. */
function withGuests(game: CrewGame) {
  const first = game.players.filter((p) => p.first);
  return game.winners.map((name) => {
    const at = first.findIndex((p) => p.name === name);
    const [p] = at < 0 ? [] : first.splice(at, 1);
    return p && !p.personId ? CREWS_WORD.guest(name) : name;
  });
}

/** What each column has, and the line under the game's name: the day, and who won when they have no column. In review, only the day. */
export function inColumns(game: CrewGame, people: readonly { id: string }[], now = new Date()) {
  const gold = names(game);
  const cells = people.map(({ id }) => {
    const p = game.players.find((x) => x.personId === id);
    if (!p) return null;
    const won = gold && p.first;
    // A match has no scores: the winner's cell says by how much.
    const text = p.score ?? (!won ? CREWS_WORD.noScore : game.tied ? CREWS_WORD.tied : (game.margin?.replace("UP", "up") ?? CREWS_WORD.won));
    return { text, won };
  });
  const elsewhere = gold && !game.correctionsOpen && game.players.some((p) => p.first && !people.some(({ id }) => id === p.personId));
  const day = dayWords(new Date(game.at), now);
  // A long name wraps, and the dot never begins the second line.
  return { cells, line: elsewhere ? `${whoWonWords({ ...game, winners: withGuests(game), margin: null })}\u00a0\u00b7 ${day}` : day };
}
