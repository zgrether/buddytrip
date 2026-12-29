import { golfSeats, isGolf } from "./golf";
import type { GamePlayer, PlayedGame } from "./playedGame";
import { rulesOf } from "./sheets/library";

/**
 * What can be changed about one player behind the gear. A crew person's name, or an account's, is theirs to change, and
 * not this game's. `locked`: they could be removed if it weren't for the scores. With none of the three there is nothing to open.
 */
export function playerChanges(game: PlayedGame & { meId: string | null }, player: Pick<GamePlayer, "id" | "personId">): { rename: boolean; remove: boolean; locked: boolean } {
  const seats = isGolf(game) ? golfSeats(game) : { remove: game.players.length > rulesOf(game.config).players.least, locked: false };
  return { rename: !player.personId && player.id !== game.meId, remove: seats.remove && !seats.locked, locked: seats.remove && seats.locked };
}
