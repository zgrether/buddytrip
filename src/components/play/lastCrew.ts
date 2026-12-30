import { showOverlay } from "@/hooks/useOverlay";
import { CREW_NEW, crewAt, START } from "./paths";

/** The crew the next game begins with, on this phone: the one last picked in + Start, or at Start. `NO_CREW` is one too. */
const key = (accountId: string) => `pmdf.startCrew.v1:${accountId}`;
export const lastCrew = (accountId: string) => localStorage.getItem(key(accountId));
export const rememberCrew = (accountId: string, crewId: string) => localStorage.setItem(key(accountId), crewId);

/** The crew whose page + Start is over, until another is picked in it. */
let here: string | null | undefined;
export const crewHere = () => (here === undefined ? (crewAt(window.location.pathname)?.crewId ?? null) : here);
export const leaveCrewHere = () => void (here = null);
export function openStart() {
  here = undefined;
  showOverlay(START);
}

/** The game + New crew at Start began. The crew made from it is the next game's too; one made from any other game isn't. */
const MAKING = "pmdf.startNewCrew.v1";
export function makingCrewFrom(gameId: string) {
  sessionStorage.setItem(MAKING, gameId);
  opens = gameId;
}
/** New crew opens on that game once its page is there, and only then. */
let opens: string | null = null;
export function makeCrewIn(gameId: string) {
  if (opens !== gameId) return;
  opens = null;
  showOverlay(CREW_NEW);
}
export function rememberMade(accountId: string, gameId: string, crewId: string) {
  if (sessionStorage.getItem(MAKING) !== gameId) return;
  sessionStorage.removeItem(MAKING);
  rememberCrew(accountId, crewId);
}
