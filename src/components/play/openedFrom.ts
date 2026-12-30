import { useSyncExternalStore } from "react";
import { HOME, type CrewTab } from "./paths";

/** The game last opened from a list in this tab, and that list's page, so that ‹ goes back there. From anywhere else it goes Home. */
const KEY = "pmdf.openedFrom.v2";
/** How a list was left, for the way back to it: what it was narrowed to, and how far down. */
interface Place {
  page: string;
  choice: string | null;
  top: number;
}
const left: { place: Place | null } = { place: null };
export const placeLeft = (page: string) => (left.place?.page === page ? left.place : null);
export const forgetPlace = () => void (left.place = null);
export function openedFrom(gameId: string, place: Place) {
  sessionStorage.setItem(KEY, `${gameId} ${place.page}`);
  left.place = place;
}
export const openedFromHome = () => sessionStorage.removeItem(KEY);

/** The tab a crew's page was on when its gear was tapped, for the way back from its settings. */
let tabLeft: { crewId: string; tab: CrewTab } | null = null;
export const leaveCrewTab = (crewId: string, tab: CrewTab) => void (tabLeft = { crewId, tab });
export const crewTabLeft = (crewId: string): CrewTab => (tabLeft?.crewId === crewId ? tabLeft.tab : "current");

/** The page it was opened from. Only ever an address of ours: a tab's storage is the reader's to change. */
function pageOf(gameId: string) {
  const [id, page] = sessionStorage.getItem(KEY)?.split(" ") ?? [];
  return id === gameId && /^\/(you|crews)\/[\w/-]+$/.test(page ?? "") ? page : HOME;
}
const never = () => () => {};
export const useWayBack = (gameId: string) => useSyncExternalStore(never, () => pageOf(gameId), () => HOME);
