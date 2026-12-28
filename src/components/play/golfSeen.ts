import { useMemo, useSyncExternalStore } from "react";
import { GOLF_FORMAT_IDS, type GolfFormat } from "@/lib/golf";

/**
 * The round of golf last open in this tab. Its page, refreshed or just started, is drawn before anything is known of
 * the game, and would otherwise be a score sheet, or another format's, for a moment.
 */
interface Seen {
  gameId: string;
  format: GolfFormat;
  finished: boolean;
}
const KEY = "pmdf.golf.v2";
export const rememberGolf = (seen: Seen) => sessionStorage.setItem(KEY, JSON.stringify(seen));

const never = () => () => {};
export function useGolfSeen(gameId: string): Seen | null {
  const kept = useSyncExternalStore(never, () => sessionStorage.getItem(KEY), () => null);
  return useMemo(() => {
    try {
      const seen = JSON.parse(kept ?? "null") as Seen | null;
      return seen?.gameId === gameId && GOLF_FORMAT_IDS.includes(seen.format) ? seen : null;
    } catch {
      return null;
    }
  }, [kept, gameId]);
}
