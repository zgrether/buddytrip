import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthData, SharedUser } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { __useClient, listen, liveTopic, type LiveMessage, type LiveScope } from "@/lib/liveChannel";
import { gameChange } from "@/lib/liveUpdates";
import { getRealtimeClient } from "@/lib/supabase";
import { appRouter } from "../router";
import { createCallerFactory } from "../trpc";

/**
 * Live updates end to end on the local stack (row 94): a save through the app's own procedures, the database's
 * message, a real connection, and the code the screens use. The topic and event names are written twice, in SQL
 * and in `liveChannel.ts`; this is what holds them together.
 */

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const users: AuthData = JSON.parse(readFileSync(resolve(__dirname, "../../../.test-auth.json"), "utf8"));
const auth = { persistSession: false, autoRefreshToken: false };
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth });
/** Every connection opened, so a test can drop one without reaching into supabase-js. */
const opened: WebSocket[] = [];
class KeptWebSocket extends WebSocket {
  constructor(url: string | URL, protocols?: string | string[]) {
    super(url, protocols);
    opened.push(this);
  }
}
const client = (u: SharedUser) =>
  createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth, accessToken: async () => u.access_token, realtime: { transport: KeptWebSocket } });
const as = (u: SharedUser) => createCallerFactory(appRouter)({ supabase: client(u), user: { id: u.id, email: u.email }, membershipCache: new Map() });
const [ann, bob] = [as(users.owner), as(users.planner)];

let crewId: string;
let annP: string;
let bobP: string;
beforeAll(async () => {
  crewId = (await ann.crews.create({ name: "Live test crew" })).id;
  annP = (await ann.crews.mine()).find((c) => c.id === crewId)!.myPersonId;
  bobP = (await ann.people.add({ crewId, name: "Bob", email: users.planner.email })).id;
  await bob.crewInvites.accept({ token: (await ann.crewInvites.forPerson({ personId: bobP })).token });
});
afterAll(() => deleteTestCrew(admin, crewId));

let socket: SupabaseClient;
const stops: (() => void)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) stop();
  await socket?.removeAllChannels();
  __useClient(getRealtimeClient);
});
/**
 * Listen as `u` does on a screen, once nothing can be missed. A join says it twice: joined, then listening. What changes
 * between the two is never sent (#1801), so a test that changed something after the first could wait for good (#1859).
 */
async function hear(u: SharedUser, scope: LiveScope, id: string) {
  socket = client(u);
  __useClient(() => socket);
  const heard: LiveMessage[] = [];
  const onCatchUp = vi.fn();
  stops.push(listen(liveTopic(scope, id), { onMessage: (m) => heard.push(m), onCatchUp }));
  await vi.waitFor(() => expect(onCatchUp, "joined, then listening").toHaveBeenCalledTimes(2), 10_000);
  const kind = (name: string) => vi.waitFor(() => expect(heard.map((m) => m.kind)).toContain(name), 10_000);
  return { heard, kind, onCatchUp };
}
/** A tap's time. Two taps never share one. */
let lastTap = 0;
const tap = () => new Date((lastTap = Math.max(Date.now(), lastTap + 1))).toISOString();
/** A page just loaded by someone signed in: the browser's client, whose token has to be read from its storage first. */
async function freshPage(u: SharedUser) {
  const stored = new Map<string, string>();
  const storage = { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) };
  const page = () => createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { storage, autoRefreshToken: false }, realtime: { transport: KeptWebSocket } });
  const { error } = await page().auth.setSession(u);
  if (error) throw error;
  return page();
}
async function newGame() {
  const [gameId, a, b] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  await ann.play.start({ gameId, crewId, gameTypeId: "gtt_generic_card", setup: { players: [{ id: a, personId: annP }, { id: b, personId: bobP }] } });
  return { gameId, a, b };
}

describe("a real connection", () => {
  it("brings another person's scores to a game that is open, without a read", async () => {
    const { gameId, a, b } = await newGame();
    const { heard, kind } = await hear(users.planner, "game", gameId);
    let shown = await bob.play.get({ gameId });
    await ann.play.setScore({ gameId, enteredAt: tap(), playerId: a, label: "1", value: 7 });
    await ann.play.setScore({ gameId, enteredAt: tap(), playerId: b, label: "1", value: -3 });
    await ann.play.setScore({ gameId, enteredAt: tap(), playerId: a, label: "1", value: 8 });
    await ann.play.clearScore({ gameId, enteredAt: tap(), playerId: b, label: "1" });
    await vi.waitFor(() => expect(heard.filter((m) => m.kind === "scores")).toHaveLength(4), 10_000);
    for (const m of heard) shown = gameChange(m)?.(shown) ?? shown;
    expect(shown.scores).toEqual([{ unitId: a, label: "1", value: 8, at: expect.any(String) }]);
    const read = await bob.play.get({ gameId });
    expect({ scores: shown.scores, clears: shown.clears }).toEqual({ scores: read.scores, clears: read.clears });
    await ann.play.finish({ gameId, placements: [{ playerId: a, position: 1 }, { playerId: b, position: 2 }] });
    await kind("results");
    await kind("game");
    expect(gameChange(heard.find((m) => m.kind === "game" && m.status === "complete")!)!(shown).status).toBe("complete");
  });

  it("is joined at once on a page just loaded, and says when it can't miss anything any more", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const { gameId } = await newGame();
    socket = await freshPage(users.planner);
    __useClient(() => socket);
    const onCatchUp = vi.fn();
    const asked = Date.now();
    stops.push(listen(liveTopic("game", gameId), { onMessage: () => {}, onCatchUp }));
    await vi.waitFor(() => expect(onCatchUp).toHaveBeenCalled(), { timeout: 15_000, interval: 10 });
    // Turned down, it is seconds before supabase-js asks again (#1800).
    expect(said, "no join was turned down").not.toHaveBeenCalled();
    expect(Date.now() - asked).toBeLessThan(2_000);
    await vi.waitFor(() => expect(onCatchUp, "joined, then listening (#1801)").toHaveBeenCalledTimes(2), 10_000);
    said.mockRestore();
  });

  it("tells a crew's page about its people and its games", async () => {
    const { kind } = await hear(users.planner, "crew", crewId);
    await ann.people.rename({ personId: annP, name: "Annie" });
    await kind("people");
    await newGame();
    await kind("game_added");
  });

  it("tells Home that something on it changed", async () => {
    const { kind } = await hear(users.planner, "account", users.planner.id);
    await newGame();
    await kind("home");
  });

  it("tells a competition's board that a game was added", async () => {
    const { data: comp, error } = await client(users.owner).rpc("create_competition", { p_crew_id: crewId, p_name: "Live Cup", p_kind: "cup", p_stage_kind: "head_to_head" });
    if (error) throw new Error(error.message);
    const { kind } = await hear(users.owner, "competition", comp);
    const { data: stage } = await admin.from("competition_stages").select("id").eq("competition_id", comp).single();
    const made = await admin.from("games").insert({ crew_id: crewId, competition_id: comp, stage_id: stage!.id, game_type_id: "gtt_skins" });
    if (made.error) throw new Error(made.error.message);
    await kind("game_added");
  });

  it("refuses someone who can't see it, and says so", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const { gameId, a } = await newGame();
    socket = client(users.outsider);
    __useClient(() => socket);
    const onMessage = vi.fn();
    const onCatchUp = vi.fn();
    stops.push(listen(liveTopic("game", gameId), { onMessage, onCatchUp }));
    await vi.waitFor(() => expect(said.mock.calls.flat().join()).toMatch(/not live .*Unauthorized/), 10_000);
    await ann.play.setScore({ gameId, enteredAt: tap(), playerId: a, label: "1", value: 1 });
    await new Promise((r) => setTimeout(r, 500));
    expect(onMessage).not.toHaveBeenCalled();
    expect(onCatchUp).not.toHaveBeenCalled();
    said.mockRestore();
  });

  it("joins again by itself after a drop, and catches up", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const { gameId, a } = await newGame();
    const { heard, onCatchUp } = await hear(users.planner, "game", gameId);
    opened.at(-1)!.close();
    await ann.play.setScore({ gameId, enteredAt: tap(), playerId: a, label: "1", value: 2 });
    await vi.waitFor(() => expect(onCatchUp).toHaveBeenCalledTimes(4), 15_000);
    await ann.play.setScore({ gameId, enteredAt: tap(), playerId: a, label: "2", value: 3 });
    await vi.waitFor(() => expect(heard.some((m) => JSON.stringify(m).includes('"unit":"2"'))).toBe(true), 10_000);
    said.mockRestore();
  });
});
