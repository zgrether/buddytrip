import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/router";
import type { HomeItem } from "./home";
import { coalesceInvalidation } from "./invalidationCoalescer";
import type { LiveMessage } from "./liveChannel";
import { HOME_KEY, lookAgain } from "./liveUpdates";
import type { CrewColor, CrewMark } from "./storedNames";
import { trpc } from "./trpc-client";

type Out = inferRouterOutputs<AppRouter>;
export interface CrewLooks { name: string; color: CrewColor; mark: CrewMark }
/** A crew as it is now, in the words of the message that says so (migration 018). */
export interface CrewNow extends CrewLooks {
  crewId: string;
  archivedAt: string | null;
  deletedAt: string | null;
  /** Deleted, and nobody can restore it any more. */
  gone?: boolean;
}
export const crewNow = (message: LiveMessage): CrewNow | null => (message.kind === "crew" && typeof message.crewId === "string" ? (message as unknown as CrewNow) : null);

/** Saves of a crew's name, color and icon. What is shown is already what they'll make it. */
export const crewSaves = (crewId: string) => ["crews.update", crewId];

/** Every cached page under this key, read again where it's on the screen, and otherwise when it next is. */
export const readAgain = (queries: QueryClient, queryKey: QueryKey) =>
  lookAgain(`live:${JSON.stringify(queryKey)}`, () => queries.isFetching({ queryKey }) > 0, () => void queries.invalidateQueries({ queryKey }));

/** Who is in a crew, wherever it's shown. */
export function crewPeopleAgain(queries: QueryClient, crewId: string): void {
  for (const key of [trpc.people.members, trpc.people.waiting, trpc.people.list]) readAgain(queries, getQueryKey(key, { crewId }));
  readAgain(queries, getQueryKey(trpc.crews.get, { crewId }));
}

const homeSoon = (queries: QueryClient) => coalesceInvalidation(HOME_KEY, () => {
  const queryKey = getQueryKey(trpc.home.get);
  lookAgain(HOME_KEY, () => queries.isFetching({ queryKey }) > 0, () => void queries.invalidateQueries({ queryKey }));
});

/** A new name, color or icon, wherever the crew is drawn. It reads nothing. */
export function showCrew(queries: QueryClient, crewId: string, { name, color, mark }: CrewLooks): void {
  const look = { name, color, mark };
  const put = <T,>(queryKey: QueryKey, change: (data: T) => T) => queries.setQueriesData<T>({ queryKey }, (data) => data && change(data));
  const inOne = <C extends { id: string }>(c: C): C => (c.id === crewId ? { ...c, ...look } : c);
  const inItem = <I extends { crew: HomeItem["crew"] }>(i: I): I => (i.crew?.id === crewId ? { ...i, crew: { ...i.crew, ...look } } : i);

  put<Out["home"]["get"]>(getQueryKey(trpc.home.get), (d) => ({ ...d, current: d.current.map(inItem), comingUp: d.comingUp.map(inItem), recent: d.recent.map(inItem) }));
  put<{ pages: Out["home"]["finished"][] }>(getQueryKey(trpc.home.finished), (d) => ({ ...d, pages: d.pages.map((p) => ({ ...p, games: p.games.map(inItem) })) }));
  put<Out["home"]["finishedIn"]>(getQueryKey(trpc.home.finishedIn), (d) => ({ ...d, crews: d.crews.map((c) => (c.id === crewId ? { ...c, name } : c)) }));
  put<Out["crewPage"]["list"]>(getQueryKey(trpc.crewPage.list), (d) => ({ ...d, crews: d.crews.map(inOne) }));
  put<Out["crewPage"]["current"]>(getQueryKey(trpc.crewPage.current), (d) => ({ ...d, current: d.current.map(inItem) }));
  put<Out["crews"]["mine"]>(getQueryKey(trpc.crews.mine), (d) => d.map(inOne));
  put<Out["crews"]["get"]>(getQueryKey(trpc.crews.get), inOne);
  put<Out["play"]["get"]>(getQueryKey(trpc.play.get), (d) => (d.crewId === crewId && d.crew ? { ...d, crew: { ...d.crew, ...look } } : d));
}

/**
 * A crew that changed, by anyone. An archived or deleted one keeps its look, so a message about one is always that it was
 * just ended, and one about any other is a new look wherever the crew is already shown as it was. Only a crew that was
 * ended or came back makes a list or an open game read itself again.
 */
export function crewChanged(queries: QueryClient, now: CrewNow): void {
  const { crewId, archivedAt, deletedAt, gone = false } = now;
  const ended = !!archivedAt || !!deletedAt;
  const key = {
    home: getQueryKey(trpc.home.get), list: getQueryKey(trpc.crewPage.list), archived: getQueryKey(trpc.crewPage.archived),
    mine: getQueryKey(trpc.crews.mine), crew: getQueryKey(trpc.crews.get, { crewId }, "query"), games: getQueryKey(trpc.play.get),
  };
  const all = <T,>(queryKey: QueryKey) => queries.getQueriesData<T>({ queryKey }).flatMap(([, data]) => (data ? [data] : []));

  // Before the new look is put in, which is what tells a new look from a crew that came back.
  const newLook = !ended && all<Out["home"]["get"]>(key.home).some((d) => [...d.current, ...d.recent].some(({ crew }) => crew?.id === crewId && (crew.name !== now.name || crew.color !== now.color || crew.mark !== now.mark)));
  const listed = !ended && all<Out["crewPage"]["list"]>(key.list).every((d) => d.crews.some((c) => c.id === crewId));
  const known = all<Out["crews"]["mine"]>(key.mine).every((d) => d.some((c) => c.id === crewId));
  const inArchived = all<Out["crewPage"]["archived"]>(key.archived).some((d) => [...d.archived, ...d.deleted].some((c) => c.id === crewId));
  const page = queries.getQueryState<Out["crews"]["get"]>(key.crew);
  const pageWasGone = !!page && (page.status === "error" || !!page.data?.deleted_at);
  const games = queries.getQueryCache().findAll({ queryKey: key.games }).filter((q) => (q.state.data as Out["play"]["get"] | undefined)?.crewId === crewId);
  const shut = games.filter((q) => deletedAt || q.state.status === "error");

  showCrew(queries, crewId, now);
  const state = { archived_at: archivedAt, deleted_at: deletedAt };
  const putPage = () => void queries.setQueryData<Out["crews"]["get"]>(key.crew, (d) => d && { ...d, ...state, gone });
  putPage();
  // Its page says it was deleted, by name. A read of it on its way knows less: it's from before, or refused.
  const pageKnows = !!deletedAt && !!page?.data;
  if (pageKnows) void queries.cancelQueries({ queryKey: key.crew }).then(putPage);
  queries.setQueriesData<Out["crews"]["mine"]>({ queryKey: key.mine }, (d) => d?.map((c) => (c.id === crewId ? { ...c, ...state } : c)));
  queries.setQueriesData<Out["play"]["get"]>({ queryKey: key.games }, (d) => (d?.crewId === crewId && d.crew ? { ...d, crew: { ...d.crew, archived_at: archivedAt } } : d));

  // A read on its way may have been answered before this, and would put the old crew back: it's followed by another.
  const late = Object.entries(key).filter(([, queryKey]) => queries.isFetching({ queryKey }) > 0);
  for (const [screen, queryKey] of late) if (screen !== "home" && !(screen === "crew" && pageKnows)) readAgain(queries, queryKey);
  if (!newLook || late.some(([screen]) => screen === "home")) homeSoon(queries);
  if (!listed) readAgain(queries, key.list);
  if (!known) readAgain(queries, key.mine);
  if (ended || inArchived) readAgain(queries, key.archived);
  if (pageWasGone && !deletedAt) {
    readAgain(queries, key.crew);
    readAgain(queries, getQueryKey(trpc.crewPage.current, { crewId }, "query"));
  }
  for (const q of shut) readAgain(queries, q.queryKey);
}
