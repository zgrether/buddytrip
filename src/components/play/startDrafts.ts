import { closeOverlay } from "@/hooks/useOverlay";
import type { StartDraft } from "@/lib/startDraft";

/** A game being started, kept for the tab, so a refresh and the browser's forward button find it as it was. */
/** Whose the free sheet is, before anyone signs in. */
export const NOBODY = "signed-out";
const mine = (accountId: string) => `pmdf.start.v1:${accountId}:`;
export const draftKey = (accountId: string, sheetId: string, crewId: string) => `${mine(accountId)}${sheetId}:${crewId}`;

export function readDraft<D extends StartDraft = StartDraft>(key: string): D | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null") as D | null;
  } catch {
    return null;
  }
}
export const keepDraft = (key: string, draft: StartDraft) => sessionStorage.setItem(key, JSON.stringify(draft));
export const dropDraft = (key: string) => sessionStorage.removeItem(key);
/** Starting over: the people picked, the names typed and the game's name go, for every crew they were tried with. */
export const dropDrafts = (accountId: string) => Object.keys(sessionStorage).filter((k) => k.startsWith(mine(accountId))).forEach(dropDraft);

/** Cancel means it: going forward again finds nothing. */
export function cancelStart(accountId: string | undefined) {
  if (accountId) dropDrafts(accountId);
  closeOverlay();
}

/** What another account was starting in this tab before this one signed in. Not what nobody was: that is theirs now. */
export function dropOthersDrafts(accountId: string) {
  try {
    Object.keys(sessionStorage).filter((k) => k.startsWith("pmdf.start.v1:") && ![accountId, NOBODY].some((id) => k.startsWith(mine(id)))).forEach(dropDraft);
  } catch {
    // Storage is off, so nothing was kept.
  }
}
