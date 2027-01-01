import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import type { AuthData, SharedUser } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { CREW_REFUSAL_WORD, GAME_REFUSAL_WORD, NO_ACCESS_WORD } from "@/lib/vocabulary";
import { appRouter } from "../router";
import { createCallerFactory } from "../trpc";

/**
 * Your games, and a game that gets a crew, through the app's own procedures on the local stack. The database's rules have
 * their own tests (keepIt.guard.test.ts). The logins are shared with other files, so every name here is this file's own.
 */

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const users: AuthData = JSON.parse(readFileSync(resolve(__dirname, "../../../.test-auth.json"), "utf8"));
const auth = { persistSession: false, autoRefreshToken: false };
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth });
let asked = 0;
const as = (u: SharedUser) =>
  createCallerFactory(appRouter)({
    supabase: createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth, accessToken: async () => u.access_token, global: { fetch: (...args) => (asked++, fetch(...args)) } }),
    user: { id: u.id, email: u.email },
    membershipCache: new Map(),
  });
type Caller = ReturnType<typeof as>;
const [ann, bob, cat, eve] = [as(users.owner), as(users.planner), as(users.member), as(users.outsider)];
const FORBIDDEN = { code: "FORBIDDEN", message: NO_ACCESS_WORD };

const crews: string[] = [];
const games: string[] = [];
afterAll(async () => {
  await admin.from("games").delete().in("id", games);
  for (const id of crews) await deleteTestCrew(admin, id);
});

const email = () => `gc-${randomUUID().slice(0, 8)}@example.com`;
const own = (name: string) => `${name} ${randomUUID().slice(0, 8)}`;
/** Someone's crew, and the person behind each name in it. */
async function crewOf(who: Caller, name: string, people: string[]) {
  const { id } = await who.crews.create({ name });
  crews.push(id);
  const ids: string[] = [];
  for (const name of people) ids.push((await who.people.add({ crewId: id, name, email: email() })).id);
  return { id, people: ids };
}
/** A sheet in no crew: whoever's it is, then these names. */
async function sheet(who: Caller, names: string[], scores?: number[]) {
  const gameId = randomUUID();
  games.push(gameId);
  const seats = ["Me", ...names].map(() => randomUUID());
  await who.play.start({ gameId, crewId: null, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { players: ["Me", ...names].map((name, seat) => ({ id: seats[seat], name, seat, isMe: seat === 0 })) } });
  if (scores) {
    for (const [i, value] of scores.entries()) await who.play.setScore({ gameId, enteredAt: new Date().toISOString(), playerId: seats[i], label: "1", value });
    await who.play.finish({ gameId });
  }
  return { gameId, seats };
}

describe("the crew a finished game asks about", () => {
  // One Not now counts for every game of that login's, so none is left for the next test, in whatever order they run.
  afterEach(async () => {
    const { error } = await admin.from("games").delete().in("id", games).eq("crew_declined", true);
    if (error) throw error;
  });

  it("is the one crew of mine with everyone in it, with who is who", async () => {
    const [mom, dad] = [own("Mom"), own("Dad")];
    const { gameId, seats } = await sheet(ann, [` ${mom.toUpperCase()} `, dad]);
    expect(await ann.gameCrew.suggest({ gameId }), "nobody has them").toEqual({ ask: "make" });

    // Another login's crew with the same names is never suggested, or shown.
    const theirs = await crewOf(eve, "Eve's own", [mom, dad]);
    expect(await ann.gameCrew.suggest({ gameId })).toEqual({ ask: "make" });
    expect((await ann.gameCrew.crews({ gameId })).map((c) => c.id)).not.toContain(theirs.id);

    const mine = await crewOf(ann, "Mine", [mom, dad]);
    asked = 0;
    expect(await ann.gameCrew.suggest({ gameId })).toEqual({
      ask: "add", crew: { id: mine.id, name: "Mine", color: "default", mark: "pmdf" },
      seats: expect.arrayContaining([{ id: seats[1], personId: mine.people[0] }, { id: seats[2], personId: mine.people[1] }]),
    });
    expect(asked, "three reads").toBe(3);

    // Two of mine that both have them: neither, and no new one either.
    const second = await crewOf(ann, "Mine too", [mom, dad]);
    expect(await ann.gameCrew.suggest({ gameId })).toBeNull();
    // One that's archived doesn't count.
    await admin.from("crews").update({ archived_at: new Date().toISOString() }).eq("id", second.id);
    expect(await ann.gameCrew.suggest({ gameId })).toMatchObject({ ask: "add", crew: { id: mine.id } });
    expect((await ann.gameCrew.crews({ gameId })).map((c) => c.id)).not.toContain(second.id);
  });

  it("is the crew with everyone but one, who stays a guest, and never one of two", async () => {
    const [mom, dad, steve] = [own("Mom"), own("Dad"), own("Steve")];
    const { gameId, seats } = await sheet(ann, [mom, steve, dad]);
    const mine = await crewOf(ann, "Mine", [mom, dad]);
    const offer = await ann.gameCrew.suggest({ gameId });
    expect(offer).toMatchObject({ ask: "add", crew: { id: mine.id } });
    expect(offer?.ask === "add" && offer.seats.find((s) => s.id === seats[2]), "Steve").toBeUndefined();
    expect(offer).toMatchObject({ seats: expect.arrayContaining([{ id: seats[1], personId: mine.people[0] }, { id: seats[3], personId: mine.people[1] }]) });
    // A crew with everyone comes first, whatever another is one short of.
    const whole = await crewOf(ann, "Whole", [mom, dad, steve]);
    expect(await ann.gameCrew.suggest({ gameId })).toMatchObject({ ask: "add", crew: { id: whole.id } });
    await admin.from("crews").update({ archived_at: new Date().toISOString() }).eq("id", whole.id);
    await crewOf(ann, "Mine too", [mom, dad]);
    expect(await ann.gameCrew.suggest({ gameId }), "two are one short").toEqual({ ask: "make" });
  });

  it("is never a crew I've left", async () => {
    const kate = own("Kate");
    const { id: crewId } = await crewOf(ann, "Bob was here", [kate]);
    const { id: bobP } = await ann.people.add({ crewId, name: "Bob", email: users.planner.email });
    await bob.crewInvites.accept({ token: (await ann.crewInvites.forPerson({ personId: bobP })).token });
    const { gameId } = await sheet(bob, [kate]);
    expect(await bob.gameCrew.suggest({ gameId })).toMatchObject({ ask: "add", crew: { id: crewId } });
    await bob.people.leave({ crewId });
    expect(await bob.gameCrew.suggest({ gameId })).toEqual({ ask: "make" });
    expect((await bob.gameCrew.crews({ gameId })).map((c) => c.id)).not.toContain(crewId);
  });

  it("isn't asked about again after Not now, which only its owner can say", async () => {
    const { gameId } = await sheet(ann, [own("Lou")]);
    expect(await ann.play.get({ gameId })).toMatchObject({ mine: true, crewDeclined: false });
    await expect(eve.gameCrew.decline({ gameId })).rejects.toMatchObject(FORBIDDEN);
    await ann.gameCrew.decline({ gameId });
    await ann.gameCrew.decline({ gameId });
    expect(await ann.play.get({ gameId })).toMatchObject({ mine: true, crewDeclined: true });
  });

  it("offers no new crew on any game after one Not now, and still the crew that has everyone", async () => {
    const [kim, lou] = [own("Kim"), own("Lou")];
    const [one, two] = [await sheet(ann, [lou]), await sheet(ann, [lou])];
    const theirs = await sheet(eve, [lou]);
    expect(await ann.gameCrew.suggest(two)).toEqual({ ask: "make" });
    await ann.gameCrew.decline(one);
    expect(await ann.gameCrew.suggest(two)).toBeNull();
    expect(await eve.gameCrew.suggest(theirs), "mine says nothing for another login").toEqual({ ask: "make" });

    // The declined game goes in a crew after all, and is still one of mine.
    const { id: crewId } = await crewOf(ann, "Later", [kim]);
    await ann.gameCrew.put({ gameId: one.gameId, crewId, seats: [] });
    expect(await ann.gameCrew.suggest(two)).toBeNull();
    expect(await ann.gameCrew.suggest(await sheet(ann, [kim]))).toMatchObject({ ask: "add", crew: { id: crewId } });
  });
});

describe("before the game is there", () => {
  it("says who each typed name is in my crews, and shows nobody else's", async () => {
    const [mom, lou] = [own("Mom"), own("Lou")];
    const { id: crewId, people: [momP] } = await crewOf(ann, "Before", [mom]);
    const theirs = await crewOf(eve, "Eve's before", [mom, lou]);
    const names = [{ id: randomUUID(), name: ` ${mom.toUpperCase()}` }, { id: randomUUID(), name: lou }];
    const found = await ann.gameCrew.crewsWith({ names, playing: true });
    expect(found.find((c) => c.id === crewId)!.seats).toEqual([{ id: names[0].id, personId: momP, people: 1 }, { id: names[1].id, personId: null, people: 0 }]);
    expect(found.map((c) => c.id)).not.toContain(theirs.id);
  });
});

describe("putting it in one", () => {
  it("takes the people it's told, once, and keeps the rest as names", async () => {
    const [mom, lou] = [own("Mom"), own("Lou")];
    const { id: crewId, people: [momP] } = await crewOf(ann, "Put", [mom]);
    const { gameId, seats } = await sheet(ann, ["Momma", lou], [3, 9, 5]);
    const { myPersonId } = (await ann.crews.mine()).find((c) => c.id === crewId)!;
    expect((await ann.gameCrew.crews({ gameId })).find((c) => c.id === crewId)).toEqual({
      id: crewId, name: "Put", color: "default", mark: "pmdf", myPersonId, count: 2, some: [mom],
      seats: [{ id: seats[1], personId: null, people: 0 }, { id: seats[2], personId: null, people: 0 }],
    });
    const put = { gameId, crewId, seats: [{ id: seats[1], personId: momP }] };
    await expect(eve.gameCrew.put(put)).rejects.toMatchObject(FORBIDDEN);
    await expect(ann.gameCrew.put({ ...put, seats: seats.slice(1).map((id) => ({ id, personId: momP })) })).rejects.toMatchObject({ code: "CONFLICT", message: GAME_REFUSAL_WORD.person_twice });
    await ann.gameCrew.put(put);
    await ann.gameCrew.put(put);
    const game = await ann.play.get({ gameId });
    expect(game).toMatchObject({ crewId, mine: false, status: "complete", access: "manage", crew: { name: "Put" } });
    expect(game.players.map((p) => [p.name === lou, p.personId])).toEqual([[false, (await ann.crews.mine()).find((c) => c.id === crewId)!.myPersonId], [false, momP], [true, null]]);
    expect(game.scores.map((s) => s.value).sort()).toEqual([3, 5, 9]);
    const other = await crewOf(ann, "Not here too", []);
    await expect(ann.gameCrew.put({ ...put, crewId: other.id })).rejects.toMatchObject({ code: "CONFLICT", message: GAME_REFUSAL_WORD.game_has_crew });
  });

  it("makes a crew from it, all or nothing, once however often it's sent", async () => {
    const { gameId, seats } = await sheet(ann, ["Sam", "Alex"], [1, 2, 3]);
    const make: Parameters<typeof ann.gameCrew.make>[0] = { gameId, name: "From a game", color: "purple", mark: "spade", people: [{ id: seats[1], name: "Sammy", email: email(), role: "admin" }, { name: "Kate", email: users.member.email, role: "member" }] };
    await expect(eve.gameCrew.make(make)).rejects.toMatchObject(FORBIDDEN);
    await expect(ann.gameCrew.make({ ...make, people: [make.people[0], { ...make.people[1], email: "nope" }] })).rejects.toMatchObject({ code: "CONFLICT", message: CREW_REFUSAL_WORD.email_invalid });
    expect((await ann.crews.mine()).map((c) => c.name), "a refused one leaves no crew").not.toContain("From a game");
    const { crewId } = await ann.gameCrew.make(make);
    crews.push(crewId);
    expect(await ann.gameCrew.make(make)).toEqual({ crewId });
    expect((await ann.crews.mine()).filter((c) => c.name === "From a game")).toMatchObject([{ id: crewId, color: "purple", mark: "spade", myRole: "admin" }]);
    // Everyone is invited, and someone with an account no less than anyone else.
    const { people } = await ann.people.list({ crewId, state: "pending" });
    expect(people.map((p) => [p.name, p.role, p.account])).toEqual([["Kate", "member", null], ["Sammy", "admin", null]]);
    expect((await ann.play.get({ gameId })).players.map((p) => [p.name, !!p.personId]).slice(1)).toEqual([["Sammy", true], ["Alex", false]]);
  });

  it("checks an email for the person whose game it is", async () => {
    const { gameId } = await sheet(ann, ["Sam"]);
    expect(await ann.gameCrew.checkEmail({ gameId, email: users.member.email })).toEqual({ has: "account", sends: false });
    expect(await ann.gameCrew.checkEmail({ gameId, email: email() })).toEqual({ has: "none", sends: false });
    expect(await ann.gameCrew.checkEmail({ email: users.member.email }), "no game").toEqual({ has: "account", sends: false });
    expect(await ann.gameCrew.checkEmail({ email: email() }), "no game").toEqual({ has: "none", sends: false });
    await expect(eve.gameCrew.checkEmail({ gameId, email: users.member.email })).rejects.toMatchObject(FORBIDDEN);
  });
});

describe("Your games", () => {
  // Cat's, because `lists.api.test.ts` counts what is on Ann's Home and Bob's, and these are later than its games.
  it("is every finished game, newest first, a page at a time, with who won and none of the scores", async () => {
    const [mom, tag] = [own("Mom"), own("Archived")];
    const old = await crewOf(cat, tag, [mom]);
    const won = await sheet(cat, [mom], [1, 5]);
    const tied = await sheet(cat, [mom], [5, 5]);
    const live = await sheet(cat, [mom]);
    await cat.gameCrew.put({ gameId: tied.gameId, crewId: old.id, seats: [] });
    // A match between two pairs, over early.
    const [gameId, a, b, matchId, ...seats] = Array.from({ length: 8 }, () => randomUUID());
    games.push(gameId);
    await cat.play.start({
      gameId, crewId: null, gameTypeId: "gtt_match_play",
      setup: {
        entryMode: "outcome", scorecardSchema: { units: { count: 9, labels: Array.from({ length: 9 }, (_, i) => String(i + 1)) } }, groups: [{ id: a }, { id: b }],
        players: ["Me", "Lou", "Jo", "Kay"].map((name, seat) => ({ id: seats[seat], name, seat, isMe: seat === 0, groupId: seat % 2 ? b : a })), matches: [{ id: matchId, number: 1, aGroupId: a, bGroupId: b }],
      },
    });
    for (const hole of [1, 2, 3, 4, 5]) await cat.play.setHole({ gameId, enteredAt: new Date().toISOString(), matchId, hole, result: "side_b" });
    await cat.play.finish({ gameId });
    // The two at one moment are told apart by their ids. All are later than any other test's.
    const same = [won.gameId, gameId].sort();
    for (const [id, at] of [[tied.gameId, "2035-01-02"], [won.gameId, "2035-01-01"], [gameId, "2035-01-01"]]) await admin.from("games").update({ finished_at: at }).eq("id", id);
    await admin.from("crews").update({ archived_at: new Date().toISOString() }).eq("id", old.id);

    asked = 0;
    const first = await cat.home.finished({ limit: 2 });
    expect(asked, "one read").toBe(1);
    const second = await cat.home.finished({ limit: 2, cursor: first.nextCursor });
    const all = [...first.games, ...second.games];
    expect(all.slice(0, 3).map((g) => g.id)).toEqual([tied.gameId, ...same]);
    expect(all.map((g) => g.id)).not.toContain(live.gameId);
    const row = (id: string) => all.find((g) => g.id === id);
    expect(row(tied.gameId)).toEqual({ id: tied.gameId, title: null, at: expect.stringContaining("2035-01-02"), crew: { id: old.id, name: tag, color: "default", mark: "pmdf" }, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", winners: [expect.any(String), mom], tied: true, margin: null, correctionsOpen: false });
    expect(row(won.gameId)).toMatchObject({ winners: [mom], tied: false, margin: null, crew: null });
    expect(row(gameId)).toMatchObject({ winners: ["Lou", "Kay"], tied: false, margin: "5&4" });

    // Open for corrections it says so, here and on Home, and closed again it doesn't.
    const says = async () => [(await cat.home.finished({ crew: "none" })).games, (await cat.home.get({ today: "2035-01-03" })).recent.map((g) => ({ id: g.id, correctionsOpen: g.game!.correctionsOpen }))]
      .map((games) => games.find((g) => g.id === won.gameId)?.correctionsOpen);
    expect(await says()).toEqual([false, false]);
    await cat.play.reopen({ gameId: won.gameId });
    expect(await says()).toEqual([true, true]);
    await cat.play.finish({ gameId: won.gameId });
    expect(await says()).toEqual([false, false]);

    // An archived crew's are kept here, and can be asked for.
    expect((await cat.home.finished({ crew: old.id })).games.map((g) => g.id)).toEqual([tied.gameId]);
    expect((await cat.home.finished({ crew: "none", limit: 2 })).games.map((g) => g.id)).toEqual(same);
    const filters = await cat.home.finishedIn();
    expect(filters.crews).toContainEqual({ id: old.id, name: tag });
    expect(filters.loose).toBe(true);
    expect((await eve.home.finished({ crew: old.id })).games, "someone else's crew").toEqual([]);
    expect((await eve.home.finishedIn()).crews.map((c) => c.id)).not.toContain(old.id);
    expect(JSON.stringify(first).length / 2, "bytes a row").toBeLessThan(500);
  });
});
