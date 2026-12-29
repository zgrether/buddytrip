import type { QueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { trpc } from "@/lib/trpc-client";
import type { AppRouter } from "@/server/router";

type Home = inferRouterOutputs<AppRouter>["home"];

/** Games deleted from this tab since it was loaded, so that no copy it still holds of one is ever drawn (P2-22). */
const deleted = new Set<string>();
export const isDeleted = (gameId: string) => deleted.has(gameId);

/** The delete went through: it leaves every list at once, and a list already on its way can't bring it back. */
export async function forgetGame(queries: QueryClient, gameId: string) {
  deleted.add(gameId);
  const [home, finished] = [{ queryKey: getQueryKey(trpc.home.get) }, { queryKey: getQueryKey(trpc.home.finished) }];
  await Promise.all([queries.cancelQueries(home), queries.cancelQueries(finished)]);
  const without = <T extends { id: string }>(items: T[]) => items.filter((i) => i.id !== gameId);
  queries.setQueriesData<Home["get"]>(home, (d) => d && { ...d, current: without(d.current), recent: without(d.recent) });
  queries.setQueriesData<{ pages: Home["finished"][] }>(finished, (d) => d && { ...d, pages: d.pages.map((p) => ({ ...p, games: without(p.games) })) });
}
