import { timeOf } from "./entryOrder";
import type { PlayedGame } from "./playedGame";
import { hasScores } from "./playSetup";
import { ASK_WORD, dayWords } from "./vocabulary";

/** Asking whoever runs a game to finish it (GAME_LOOP.md section 6; the database's side is migration 012). */
export const ASK_AFTER_MS = 3 * 86_400_000;

interface Asked {
  askedAt: string | null;
  /** When a score, a correction or a clear last reached the database. */
  lastScoredAt: string | null;
}
export type AskState = { kind: "asked"; finishesAt: Date } | { kind: "quiet"; since: Date };

/**
 * What a live game's sheet says about finishing it: someone has asked, or nobody has scored for three days. Null is
 * nothing. A score that came since the game was read counts by its own time.
 */
export function askState(game: Pick<PlayedGame, "status" | "scoringEnabled" | "competitionId" | "scores" | "holes" | "skins" | "clears"> & { finishing: Asked }, now: number): AskState | null {
  const { askedAt, lastScoredAt } = game.finishing;
  // With no score on it there is nothing to finish, though a clear counts as scoring.
  if (!hasScores(game)) return null;
  if (game.status !== "active" || !game.scoringEnabled || game.competitionId) return null;
  if (askedAt) return { kind: "asked", finishesAt: new Date(Date.parse(askedAt) + ASK_AFTER_MS) };
  if (!lastScoredAt) return null;
  const last = [...game.scores, ...game.holes, ...game.skins, ...(game.clears ?? [])].reduce((t, e) => Math.max(t, timeOf(e.at)), Date.parse(lastScoredAt));
  return now - last >= ASK_AFTER_MS ? { kind: "quiet", since: new Date(last) } : null;
}

interface Told<Face> {
  organizer: Face | null;
  iOrganize: boolean;
  /** Null once whoever asked has gone. */
  askedBy: Face | null;
  iAsked: boolean;
}
/** What the card says once someone has asked: to the one who did, to the organizer, and to anyone else, a crew admin included. */
export function askedCard<Face extends { name: string }>({ organizer, iOrganize, askedBy, iAsked }: Told<Face>, finishesAt: Date) {
  const day = dayWords(finishesAt);
  if (iOrganize && !iAsked) return { face: askedBy ?? organizer, title: ASK_WORD.wantsYou(askedBy?.name), sub: ASK_WORD.finishesUnlessYou(day) };
  return { face: organizer ?? askedBy, title: ASK_WORD.asked(iAsked ? ASK_WORD.you : askedBy?.name, organizer?.name), sub: ASK_WORD.finishes(day) };
}
