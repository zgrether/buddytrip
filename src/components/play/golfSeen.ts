import { useSyncExternalStore } from "react";

/**
 * The round of golf last open in this tab. Its page, refreshed or just started, is drawn before anything is known of
 * the game, and would otherwise be a score sheet for a moment.
 */
const KEY = "pmdf.golf.v1";
export const rememberGolf = (gameId: string) => sessionStorage.setItem(KEY, gameId);

const never = () => () => {};
export const useGolfSeen = (gameId: string) => useSyncExternalStore(never, () => sessionStorage.getItem(KEY) === gameId, () => false);
