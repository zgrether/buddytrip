import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { crewChanged, crewNow, showCrew } from "./crewChange";
import { __resetInvalidationCoalescer, COALESCE_WINDOW_MS } from "./invalidationCoalescer";
import { trpc } from "./trpc-client";

/** What a message about a crew does to each screen that shows it, and what it makes them ask for (P3-03). */

const OLD = { name: "Family", color: "red", mark: "home" } as const;
const NEW = { name: "Family", color: "blue", mark: "home" } as const;
const crew = { id: "c", ...OLD };
const other = { id: "o", ...OLD };
const DAY = "2026-12-30T12:00:00Z";
const now = (over: object = {}) => ({ crewId: "c", ...NEW, archivedAt: null, deletedAt: null, ...over });

const KEYS = {
  home: getQueryKey(trpc.home.get), list: getQueryKey(trpc.crewPage.list), archived: getQueryKey(trpc.crewPage.archived), mine: getQueryKey(trpc.crews.mine),
  crew: getQueryKey(trpc.crews.get, { crewId: "c" }, "query"), current: getQueryKey(trpc.crewPage.current, { crewId: "c" }, "query"),
  game: getQueryKey(trpc.play.get, { gameId: "g" }, "query"), loose: getQueryKey(trpc.play.get, { gameId: "l" }, "query"),
};
type Screen = keyof typeof KEYS;
let queries: QueryClient;
let read: Screen[];
let stops: (() => void)[];
const DATA: Record<Screen, object> = {
  home: { current: [{ id: "g", crew }, { id: "x", crew: other }, { id: "l", crew: null }], comingUp: [], recent: [{ id: "h", crew }], more: false },
  list: { crews: [crew, other], archived: 0 }, archived: { archived: [], deleted: [] },
  mine: [{ ...crew, archived_at: null, deleted_at: null }], crew: { ...crew, archived_at: null, deleted_at: null, access: "see" },
  current: { current: [{ id: "g", crew }] },
  game: { id: "g", crewId: "c", crew: { ...OLD, archived_at: null } }, loose: { id: "l", crewId: null, crew: null },
};
/** Each of these is on the screen, with its answer in. */
const showing = (over: Partial<Record<Screen, object>> = {}) => {
  for (const screen of Object.keys(KEYS) as Screen[]) {
    queries.setQueryData(KEYS[screen], over[screen] ?? DATA[screen]);
    stops.push(new QueryObserver(queries, { queryKey: KEYS[screen], staleTime: Infinity, queryFn: () => (read.push(screen), over[screen] ?? DATA[screen]) }).subscribe(() => {}));
  }
};
const settle = () => vi.advanceTimersByTimeAsync(3 * COALESCE_WINDOW_MS);
const get = <T,>(screen: Screen) => queries.getQueryData(KEYS[screen]) as T;

beforeEach(() => {
  vi.useFakeTimers();
  queries = new QueryClient();
  read = [];
  stops = [];
});
afterEach(() => {
  for (const stop of stops) stop();
  queries.clear();
  __resetInvalidationCoalescer();
  vi.useRealTimers();
});

it("a new color is on every screen at once, and none of them asks for anything", async () => {
  showing();
  crewChanged(queries, now());
  expect(get("home")).toMatchObject({ current: [{ crew: { color: "blue" } }, { crew: { color: "red" } }, { crew: null }], recent: [{ crew: { color: "blue" } }] });
  expect(get("list")).toMatchObject({ crews: [{ color: "blue" }, { color: "red" }] });
  expect(get("mine")).toMatchObject([{ color: "blue" }]);
  expect(get("crew")).toMatchObject({ color: "blue", access: "see" });
  expect(get("current")).toMatchObject({ current: [{ crew: { color: "blue" } }] });
  expect(get("game")).toMatchObject({ crew: { color: "blue" } });
  expect(get("loose")).toEqual(DATA.loose);
  await settle();
  expect(read).toEqual([]);
});

it("archived: its page and its games know at once, and the lists are read again", async () => {
  showing();
  crewChanged(queries, now({ ...OLD, archivedAt: DAY }));
  expect(get("crew")).toMatchObject({ archived_at: DAY });
  expect(get("mine"), "+ Start leaves it out").toMatchObject([{ archived_at: DAY }]);
  expect(get("game")).toMatchObject({ crew: { archived_at: DAY } });
  await settle();
  expect(read.sort()).toEqual(["archived", "home", "list"]);
});

it("deleted: a read of its page that was on its way doesn't take back what the message said", async () => {
  showing();
  const reading = queries.fetchQuery({ queryKey: KEYS.crew, staleTime: 0, queryFn: () => new Promise((done) => setTimeout(() => done(DATA.crew), 100)) }).catch(() => {});
  crewChanged(queries, now({ ...OLD, deletedAt: DAY, gone: true }));
  expect(get("crew")).toMatchObject({ name: "Family", deleted_at: DAY, gone: true });
  await settle();
  await reading;
  expect(get("crew")).toMatchObject({ name: "Family", deleted_at: DAY, gone: true });
  expect(read).not.toContain("crew");
});

it("deleted: its page is gone at once, and an open game is read, which closes it", async () => {
  showing();
  crewChanged(queries, now({ ...OLD, deletedAt: DAY }));
  expect(get("crew")).toMatchObject({ deleted_at: DAY });
  await settle();
  expect(read.sort()).toEqual(["archived", "game", "home", "list"]);
});

it("back again: the lists read it, and so does a page that said it was gone", async () => {
  const ended = { archived_at: null, deleted_at: DAY };
  showing({ list: { crews: [other], archived: 1 }, archived: { archived: [], deleted: [crew] }, crew: { ...crew, ...ended }, mine: [] });
  crewChanged(queries, now(OLD));
  await settle();
  expect(read.sort()).toEqual(["archived", "crew", "current", "home", "list", "mine"]);
});

it("a read that was on its way when it changed is followed by another", async () => {
  showing();
  void queries.invalidateQueries({ queryKey: KEYS.list });
  expect(read).toEqual(["list"]);
  crewChanged(queries, now());
  await settle();
  expect(read).toEqual(["list", "list"]);
});

it("shows a look with nothing loaded, and takes no other message for one", () => {
  expect(() => showCrew(queries, "c", NEW)).not.toThrow();
  expect(crewNow({ kind: "home" })).toBeNull();
  expect(crewNow({ kind: "crew", ...now() })).toMatchObject({ crewId: "c", color: "blue" });
});
