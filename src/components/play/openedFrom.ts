import { useSyncExternalStore } from "react";
import { HOME, YOUR_GAMES } from "./paths";

/** The game last opened from Your games in this tab, so that ‹ goes back there. From anywhere else it goes Home. */
const KEY = "pmdf.fromYourGames.v1";
/** Which games were listed, and how far down, for the way back to them. */
interface Place {
  crew: string | null;
  top: number;
}
const left: { place: Place | null } = { place: null };
export const placeLeft = () => left.place;
export const forgetPlace = () => void (left.place = null);
export function openedFromYourGames(gameId: string, place: Place) {
  sessionStorage.setItem(KEY, gameId);
  left.place = place;
}
export const openedFromHome = () => sessionStorage.removeItem(KEY);

const never = () => () => {};
export const useWayBack = (gameId: string) => useSyncExternalStore(never, () => (sessionStorage.getItem(KEY) === gameId ? YOUR_GAMES : HOME), () => HOME);
