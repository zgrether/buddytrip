import type { FinishedGame } from "@/lib/home";
import { byMade } from "./gameCards";
import { seatName } from "./playedGames";

/** A finished game as a list shows it: who played, who won, and none of the scores. Your games and a crew's History. */
export const FINISHED_PARTS = `game_type_id, sheet, corrections_open,
  players:game_players(id, name, person_id, play_group_id, seat, created_at, account:accounts(display_name), person:people(name), listed:competition_names(name)),
  groups:play_groups(id, display_name),
  results:game_results(player_id, play_group_id, position, raw_score), matches:game_matches(margin)` as const;
export interface FinishedParts {
  game_type_id: string | null;
  sheet: string | null;
  corrections_open: boolean;
  players: { id: string; name: string | null; person_id: string | null; play_group_id: string | null; seat: number | null; created_at: string; account: { display_name: string } | null; person: { name: string } | null; listed: { name: string } | null }[];
  groups: { id: string; display_name: string | null }[];
  results: { player_id: string | null; play_group_id: string | null; position: number | null; raw_score: number | null }[];
  matches: { margin: string | null }[];
}

export function toFinished(game: FinishedParts): Pick<FinishedGame, "gameTypeId" | "sheet" | "winners" | "tied" | "margin" | "correctionsOpen"> & { players: { id: string; personId: string | null; name: string; groupId: string | null }[] } {
  const players = [...game.players].sort((a, b) => (a.seat ?? 1e6) - (b.seat ?? 1e6) || byMade(a, b)).map((p) => ({ id: p.id, personId: p.person_id, name: seatName(p) ?? "", groupId: p.play_group_id }));
  const seat = (r: FinishedParts["results"][number]) => players.findIndex((p) => p.id === r.player_id || (!!p.groupId && p.groupId === r.play_group_id));
  const first = game.results.filter((r) => r.position === 1).sort((a, b) => seat(a) - seat(b));
  // A side of a match is its players. A pair on a sheet is what the sheet called it.
  const names = (r: (typeof first)[number]) => {
    const group = game.sheet ? game.groups.find((g) => g.id === r.play_group_id)?.display_name : null;
    return group ? [group] : players.filter((p) => p.id === r.player_id || (!!r.play_group_id && p.groupId === r.play_group_id)).map((p) => p.name);
  };
  return {
    gameTypeId: game.game_type_id, sheet: game.sheet, correctionsOpen: game.corrections_open, players,
    winners: first.flatMap(names), tied: first.length > 1, margin: first.length === 1 ? (game.matches[0]?.margin ?? null) : null,
  };
}
