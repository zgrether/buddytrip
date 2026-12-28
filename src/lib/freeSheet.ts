import type { PlayedGame } from "./playedGame";
import type { SheetCell } from "./sheets/cells";
import { FREE_SHEET, rulesFor, SHEET_GAME_TYPE } from "./sheets/library";
import { labelOf } from "./sheets/result";
import { playersOf, type StartDraft } from "./startDraft";

/**
 * The score sheet someone keeps while signed out (GAME_LOOP.md section 5b). It lives in this browser and nowhere else
 * until they sign up, when `play.saveFreeSheet` makes it a game under the ids it has had since Start.
 */
export interface FreeSheet {
  gameId: string;
  title: string;
  /** In the order they sit. */
  players: { id: string; name: string }[];
  scores: { playerId: string; label: string; value: number; enteredAt: string }[];
  /** Which one is you, from the moment it's first sent, so that every retry sends the same. */
  answer?: FreeAnswer;
}
export interface FreeAnswer {
  /** Null: not playing. */
  me: string | null;
  myName?: string;
}
export const MOST_FREE = 4;

export const freeSheet = (draft: StartDraft, newId: () => string): FreeSheet => ({
  gameId: draft.gameId,
  title: draft.title.trim(),
  players: playersOf(draft, [], newId).map((p) => ({ id: p.id, name: p.name! })),
  scores: [],
});

/** With this score in it, or with none in that cell. */
export function withFreeScore(sheet: FreeSheet, { unitId, round }: SheetCell, value: number | null, enteredAt: string): FreeSheet {
  const label = labelOf(round);
  const others = sheet.scores.filter((s) => s.playerId !== unitId || s.label !== label);
  return { ...sheet, scores: value === null ? others : [...others, { playerId: unitId, label, value, enteredAt }] };
}

/**
 * To go on scoring a sheet that was already sent once: it may be saved, so what is entered from here is a game of its
 * own. Without this, the next save would find the first one and drop the new scores.
 */
export function goOnWith(sheet: FreeSheet, newId: () => string): FreeSheet {
  if (!sheet.answer) return sheet;
  const ids = new Map(sheet.players.map((p) => [p.id, newId()]));
  return {
    gameId: newId(),
    title: sheet.title,
    players: sheet.players.map((p) => ({ ...p, id: ids.get(p.id)! })),
    scores: sheet.scores.map((s) => ({ ...s, playerId: ids.get(s.playerId)! })),
  };
}

/** As the score sheet reads any game. */
export const freeGame = (sheet: FreeSheet): PlayedGame => ({
  id: sheet.gameId, crewId: null, tripId: null, competitionId: null, gameTypeId: SHEET_GAME_TYPE, sheet: FREE_SHEET.id, name: sheet.title || null,
  status: "active", scoringEnabled: true, correctionsOpen: false, entryMode: "score", config: { rules: rulesFor(FREE_SHEET) }, modifiers: {}, scorecardSchema: null,
  players: sheet.players.map((p, seat) => ({ ...p, seat, personId: null, mark: null, avatarUrl: null, groupId: null, strokes: null })),
  scores: sheet.scores.map((s) => ({ unitId: s.playerId, label: s.label, value: s.value, at: s.enteredAt })),
  groups: [], matches: [], holes: [], skins: [],
});
