import { rulesOf, SHEET_GAME_TYPE, sheetById } from "./sheets/library";
import type { GamePlayer, PlayedGame } from "./playedGame";

/** A game's players as `play.saveSetup` takes them: the whole list, each in the seat it's in here. */
export const seatsOf = (players: readonly GamePlayer[]) =>
  players.map((p, seat) => ({ id: p.id, ...(p.personId ? { personId: p.personId } : { name: p.name }), groupId: p.groupId, strokes: p.strokes, seat }));

/**
 * Play again: the same people in the same seats, the same crew and the same rules, on a sheet of its own. `crew` is who
 * is in the crew now, and `meId` the player the signed-in person is, which a game with no crew has to be told.
 */
export function rematchOf(game: PlayedGame & { specialRules: string | null }, meId: string | null, crew: readonly string[] | undefined, newId: () => string) {
  const players = game.players
    .filter((p) => !p.personId || crew?.includes(p.personId))
    .map((p, seat) => ({ id: newId(), ...(p.personId ? { personId: p.personId } : { name: p.name, ...(p.id === meId && { isMe: true }) }), seat }));
  return {
    crewId: game.crewId,
    gameTypeId: SHEET_GAME_TYPE,
    sheet: sheetById(game.sheet)?.id,
    setup: { name: game.name, config: { rules: rulesOf(game.config) }, rulesForToday: game.specialRules, players },
  } as const;
}

/** Has anything been entered? Someone who sits down after that picks a number to start at. */
export const hasScores = (game: Pick<PlayedGame, "scores" | "holes" | "skins">) => game.scores.some((s) => s.value !== null) || game.holes.length > 0 || game.skins.length > 0;

/**
 * `play.delete`, telling the truth when it's sent twice (#1794). The answer to the first can get lost, and the second
 * is then refused: there is nothing left to delete. So look: a game that can't be seen any more is gone.
 */
export async function deleteGame(play: { delete: (i: { gameId: string }) => Promise<unknown>; get: (i: { gameId: string }) => Promise<unknown> }, gameId: string): Promise<void> {
  try {
    await play.delete({ gameId });
  } catch (error) {
    if (codeOf(error) !== "FORBIDDEN") throw error;
    const found = await play.get({ gameId }).then(() => true, (e: unknown) => codeOf(e) !== "FORBIDDEN");
    if (found) throw error;
  }
}
const codeOf = (e: unknown) => (e as { data?: { code?: string } } | null)?.data?.code ?? (e as { code?: string } | null)?.code;
