import { closeOverlay } from "@/hooks/useOverlay";
import type { StartDraft } from "@/lib/startDraft";

/** A game being started, kept for the tab, so a refresh and the browser's forward button find it as it was. */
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
