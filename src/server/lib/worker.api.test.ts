import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthData, SharedUser } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { POST } from "@/app/api/worker/route";
import { GAME_REFUSAL_WORD } from "@/lib/vocabulary";
import { middleware } from "@/middleware";
import { appRouter } from "../router";
import { createCallerFactory } from "../trpc";
import { nudgeWorker, runWorker } from "./worker";

/** The worker on the local stack. The queue's own rules are tested in src/__tests__/db (rows 86 to 88, 93). */

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const must = async <T>(q: PromiseLike<{ data: T; error: { message: string } | null }>) => {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data;
};
const DAY = 86_400_000;
const crewDeleted = async (daysAgo: number | null) =>
  (await must(admin.from("crews").insert({ name: "Purge test", deleted_at: daysAgo === null ? null : new Date(Date.now() - daysAgo * DAY).toISOString() }).select("id").single()))!.id as string;
const queued = async (kind: string, payload: object, more: object = {}) =>
  (await must(admin.from("events").insert({ kind, payload, dedupe_key: randomUUID(), ...more }).select("id").single()))!.id as number;
const event = async (id: number) => (await must(admin.from("events").select("status, attempts, last_error").eq("id", id).single()))!;
const crewExists = async (id: string) => (await must(admin.from("crews").select("id").eq("id", id)))!.length === 1;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the worker", () => {
  it("deletes a crew 30 days on, and not one that was brought back", async () => {
    const [old, back] = [await crewDeleted(31), await crewDeleted(null)];
    const events = [await queued("crew_purge", { crewId: old }), await queued("crew_purge", { crewId: back })];
    await runWorker(admin);
    expect([await crewExists(old), await crewExists(back)]).toEqual([false, true]);
    for (const e of events) expect((await event(e)).status).toBe("done");
    await must(admin.from("crews").delete().eq("id", back));
  });

  it("deletes a crew of more games than one call takes, in one run", async () => {
    const crew = await crewDeleted(31);
    await must(admin.from("games").insert(Array.from({ length: 210 }, (_, n) => ({ crew_id: crew, game_type_id: "gtt_stroke_play", name: `Game ${n}` }))));
    await queued("crew_purge", { crewId: crew });
    await runWorker(admin);
    expect(await crewExists(crew)).toBe(false);
  });

  it("puts a failed one back and carries on with the rest", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const crew = await crewDeleted(31);
    const bad = await queued("crew_purge", { crewId: "not an id" });
    const unknown = await queued("push_send", {});
    const good = await queued("crew_purge", { crewId: crew });
    const run = await runWorker(admin);
    expect(run.failed).toBe(2);
    expect(await event(bad)).toMatchObject({ status: "queued", attempts: 1, last_error: expect.stringContaining("uuid") });
    expect(await event(unknown)).toMatchObject({ status: "queued", last_error: "nothing handles push_send" });
    expect((await event(good)).status).toBe("done");
    expect(said).toHaveBeenCalledTimes(2);
    await must(admin.from("events").delete().in("id", [bad, unknown]));
  });

  it("takes the one that waited as soon as the first is done", async () => {
    const key = randomUUID();
    const first = await queued("crew_purge", { crewId: randomUUID() }, { dedupe_key: key });
    let second = 0;
    await runWorker(admin, {
      crew_purge: async () => {
        second ||= await queued("crew_purge", { crewId: randomUUID() }, { dedupe_key: key });
      },
      standings_compute: async () => {},
    });
    expect([(await event(first)).status, (await event(second)).status]).toEqual(["done", "done"]);
  });
});

describe("a game someone asked to finish", () => {
  const users: AuthData = JSON.parse(readFileSync(resolve(__dirname, "../../../.test-auth.json"), "utf8"));
  const as = (u: SharedUser) => {
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false }, accessToken: async () => u.access_token });
    return createCallerFactory(appRouter)({ supabase, user: { id: u.id, email: u.email }, membershipCache: new Map() });
  };
  const [ann, bob] = [as(users.owner), as(users.planner)];
  let crewId: string;
  let people: { ann: string; bob: string };
  beforeAll(async () => {
    crewId = (await ann.crews.create({ name: "Asked finish crew" })).id;
    people = { ann: (await ann.crews.mine()).find((c) => c.id === crewId)!.myPersonId, bob: (await ann.people.add({ crewId, name: "Bob", email: users.planner.email })).id };
    await bob.crewInvites.accept({ token: (await ann.crewInvites.forPerson({ personId: people.bob })).token });
    await ann.people.rename({ personId: people.ann, name: "Ann" });
  });
  afterAll(() => deleteTestCrew(admin, crewId));

  const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
  /** Ann's game with one score each, four days old. */
  async function quietGame() {
    const [gameId, a, b] = [randomUUID(), randomUUID(), randomUUID()];
    await ann.play.start({ gameId, crewId, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { players: [{ id: a, personId: people.ann }, { id: b, personId: people.bob }] } });
    for (const [playerId, value] of [[a, 12], [b, 30]] as const) await ann.play.setScore({ gameId, playerId, label: "1", value, enteredAt: new Date().toISOString() });
    await must(admin.from("score_entries").update({ submitted_at: ago(4), entered_at: ago(4) }).eq("game_id", gameId));
    return { gameId, a, b };
  }
  /** Its event, as if the ask had been made this many days ago. */
  async function askedAgo(gameId: string, days: number) {
    await must(admin.from("games").update({ finish_asked_at: ago(days) }).eq("id", gameId));
    const [e] = (await must(admin.from("events").update({ run_after: ago(0) }).eq("kind", "game_finish").eq("dedupe_key", gameId).eq("status", "queued").select("id")))!;
    return e.id as number;
  }

  it("is asked for by a player, and everyone sees who asked whom", async () => {
    const { gameId, a } = await quietGame();
    const before = await bob.play.get({ gameId });
    expect(before.finishing).toMatchObject({ organizer: { name: "Ann" }, askedBy: null, iAsked: false, askedAt: null });
    expect(Date.now() - Date.parse(before.finishing.lastScoredAt!)).toBeGreaterThan(3 * DAY);
    await expect(ann.play.askToFinish({ gameId })).rejects.toMatchObject({ code: "CONFLICT", message: GAME_REFUSAL_WORD.finish_it_yourself });
    const { askedAt } = await bob.play.askToFinish({ gameId });
    expect((await bob.play.askToFinish({ gameId })).askedAt, "asked again").toBe(askedAt);
    for (const login of [ann, bob]) expect((await login.play.get({ gameId })).finishing).toMatchObject({ organizer: { name: "Ann" }, askedBy: { name: "Bob" }, askedAt });
    // A score calls it off, and starts the three days again.
    await ann.play.setScore({ gameId, playerId: a, label: "2", value: 1, enteredAt: new Date().toISOString() });
    const after = await bob.play.get({ gameId });
    expect(after.finishing).toMatchObject({ askedBy: null, askedAt: null });
    expect(Date.now() - Date.parse(after.finishing.lastScoredAt!)).toBeLessThan(DAY);
    await expect(bob.play.askToFinish({ gameId })).rejects.toMatchObject({ code: "CONFLICT", message: GAME_REFUSAL_WORD.scored_lately });
  });

  it("says whether the reader is the organizer or the one who asked, and an admin is neither", async () => {
    const { gameId } = await quietGame();
    await bob.play.askToFinish({ gameId });
    const told = async (login: typeof ann) => (await login.play.get({ gameId })).finishing;
    expect(await told(ann)).toMatchObject({ iOrganize: true, iAsked: false });
    expect(await told(bob)).toMatchObject({ iOrganize: false, iAsked: true });
    const { id: kate } = await ann.people.add({ crewId, name: "Kate", email: users.member.email });
    const kateLogin = as(users.member);
    await kateLogin.crewInvites.accept({ token: (await ann.crewInvites.forPerson({ personId: kate })).token });
    await ann.people.setRole({ personId: kate, role: "admin" });
    expect(await told(kateLogin)).toMatchObject({ iOrganize: false, iAsked: false, organizer: { name: "Ann" }, askedBy: { name: "Bob" } });
    await must(admin.from("games").update({ finish_asked_by: null }).eq("id", gameId));
    expect(await told(bob)).toMatchObject({ iAsked: false, askedBy: null });
  });

  it("finishes as it stands three days later, with the result a person would have saved", async () => {
    const { gameId, a, b } = await quietGame();
    await bob.play.askToFinish({ gameId });
    const early = await askedAgo(gameId, 2);
    await runWorker(admin);
    expect(await event(early)).toMatchObject({ status: "queued", attempts: 0, last_error: null });
    expect((await ann.play.get({ gameId })).status).toBe("active");

    const due = await askedAgo(gameId, 3.01);
    await runWorker(admin);
    expect((await event(due)).status).toBe("done");
    const game = await bob.play.get({ gameId });
    expect(game).toMatchObject({ status: "complete", finishing: { askedAt: null } });
    expect(game.results.map((r) => [r.player_id, r.position, r.raw_score]).sort()).toEqual([[a, 2, 12], [b, 1, 30]].sort());
  });

  it("stays open when a score called the ask off", async () => {
    const { gameId, a } = await quietGame();
    await bob.play.askToFinish({ gameId });
    const due = await askedAgo(gameId, 4);
    await ann.play.setScore({ gameId, playerId: a, label: "2", value: 1, enteredAt: new Date().toISOString() });
    await runWorker(admin);
    expect((await event(due)).status).toBe("done");
    expect((await ann.play.get({ gameId })).status).toBe("active");
  });

  it("stays open when there is nothing to finish with", async () => {
    const { gameId } = await quietGame();
    await bob.play.askToFinish({ gameId });
    await must(admin.from("score_entries").delete().eq("game_id", gameId));
    const due = await askedAgo(gameId, 4);
    await runWorker(admin);
    expect((await event(due)).status).toBe("done");
    expect((await ann.play.get({ gameId })).status).toBe("active");
  });

  it("counts a score that lands while the result is being worked out", async () => {
    const { gameId, a } = await quietGame();
    await bob.play.askToFinish({ gameId });
    await askedAgo(gameId, 4);
    // Between the worker's read and its save.
    const rpc = admin.rpc.bind(admin);
    let landed = false;
    vi.spyOn(admin, "rpc").mockImplementation(((name: string, args: object) => {
      if (name !== "finish_game_itself" || landed) return rpc(name, args);
      landed = true;
      return ann.play.setScore({ gameId, playerId: a, label: "2", value: 100, enteredAt: new Date().toISOString() }).then(() => rpc(name, args));
    }) as unknown as typeof admin.rpc);
    await runWorker(admin);
    expect(landed).toBe(true);
    expect((await ann.play.get({ gameId })).status).toBe("active");
  });

  describe("and a correction nobody came back to", () => {
    /** Finished with Bob ahead, two days ago, and opened again. */
    async function correcting() {
      const made = await quietGame();
      const { gameId } = made;
      await ann.play.finish({ gameId });
      await must(admin.from("games").update({ finished_at: ago(2) }).eq("id", gameId));
      await ann.play.reopen({ gameId });
      return made;
    }
    const fix = (gameId: string, playerId: string, value: number) => ann.play.setScore({ gameId, playerId, label: "1", value, enteredAt: new Date().toISOString() });
    /** Its event, as if it had been opened, and last changed, this many days ago. */
    async function left(gameId: string, days: number) {
      await must(admin.from("games").update({ correction_opened_at: ago(days) }).eq("id", gameId));
      await must(admin.from("score_entries").update({ submitted_at: ago(days) }).eq("game_id", gameId));
      await must(admin.from("cleared_cells").update({ arrived_at: ago(days) }).eq("game_id", gameId));
      const [e] = (await must(admin.from("events").update({ run_after: ago(0) }).eq("kind", "game_finish").eq("dedupe_key", gameId).eq("status", "queued").select("id")))!;
      return e.id as number;
    }
    const state = async (gameId: string) =>
      (await must(admin.from("games").select("status, corrections_open, correction_id, finished_at").eq("id", gameId).single()))!;
    const places = async (gameId: string) => (await ann.play.get({ gameId })).results.map((r) => [r.player_id, r.position, r.raw_score]).sort();
    const CLOSED = { status: "complete", corrections_open: false, correction_id: null };

    it("is saved a day after its last change, as a person would have", async () => {
      const { gameId, a, b } = await correcting();
      const { finished_at } = await state(gameId);
      await fix(gameId, a, 45);
      const early = await left(gameId, 0.9);
      await runWorker(admin);
      expect(await event(early)).toMatchObject({ status: "queued", attempts: 0 });
      expect((await state(gameId)).corrections_open).toBe(true);
      const due = await left(gameId, 1.1);
      await runWorker(admin);
      expect((await event(due)).status).toBe("done");
      expect(await state(gameId)).toEqual({ ...CLOSED, finished_at });
      expect(await places(gameId)).toEqual([[a, 1, 45], [b, 2, 30]].sort());
    });
    it("just closes when nothing was changed", async () => {
      const { gameId } = await correcting();
      const before = await must(admin.from("game_results").select("*").eq("game_id", gameId).order("id"));
      const due = await left(gameId, 1.1);
      await runWorker(admin);
      expect((await event(due)).status).toBe("done");
      expect(await state(gameId)).toMatchObject(CLOSED);
      expect(await must(admin.from("game_results").select("*").eq("game_id", gameId).order("id")), "the very same rows").toEqual(before);
    });
    it("stays open when its scores make no result, until a day after the next change", async () => {
      const { gameId, a, b } = await correcting();
      for (const playerId of [a, b]) await ann.play.clearScore({ gameId, playerId, label: "1", enteredAt: new Date().toISOString() });
      const due = await left(gameId, 1.1);
      await runWorker(admin);
      expect((await event(due)).status).toBe("done");
      expect((await state(gameId)).corrections_open).toBe(true);
      await fix(gameId, a, 7);
      const next = await left(gameId, 1.1);
      expect(next).not.toBe(due);
      await runWorker(admin);
      expect(await state(gameId)).toMatchObject(CLOSED);
    });
    it("counts a change that lands while the result is being worked out", async () => {
      const { gameId, a } = await correcting();
      await fix(gameId, a, 45);
      await left(gameId, 1.1);
      const rpc = admin.rpc.bind(admin);
      let landed = false;
      vi.spyOn(admin, "rpc").mockImplementation(((name: string, args: object) => {
        if (name !== "finish_game_itself" || landed) return rpc(name, args);
        landed = true;
        return fix(gameId, a, 12).then(() => rpc(name, args));
      }) as unknown as typeof admin.rpc);
      await runWorker(admin);
      expect([landed, (await state(gameId)).corrections_open]).toEqual([true, true]);
    });
  });

  describe("and golf, which nobody has to ask about", () => {
    /** Ann and Bob over two holes, the last score this many days old, and its event due. */
    async function round(days: number, scores: [who: "a" | "b", hole: string, value: number][], setup: object = {}) {
      const [gameId, a, b] = [randomUUID(), randomUUID(), randomUUID()];
      await ann.play.start({ gameId, crewId, gameTypeId: "gtt_stroke_play", setup: { scorecardSchema: { units: { count: 2, labels: ["1", "2"] } }, players: [{ id: a, personId: people.ann }, { id: b, personId: people.bob }], ...setup } });
      for (const [who, label, value] of scores) await bob.play.setScore({ gameId, playerId: { a, b }[who], label, value, enteredAt: new Date().toISOString() });
      await must(admin.from("score_entries").update({ submitted_at: ago(days), entered_at: ago(days) }).eq("game_id", gameId));
      const [e] = (await must(admin.from("events").update({ run_after: ago(0) }).eq("kind", "game_finish").eq("dedupe_key", gameId).eq("status", "queued").select("id")))!;
      return { gameId, a, b, due: e.id as number };
    }
    const status = async (gameId: string) => (await ann.play.get({ gameId })).status;
    const ALL = [["a", "1", 5], ["a", "2", 4], ["b", "1", 4], ["b", "2", 4]] as Parameters<typeof round>[1];

    it("finishes seven days after the last score, with every hole in", async () => {
      const { gameId, a, b, due } = await round(7.1, ALL);
      await runWorker(admin);
      expect((await event(due)).status).toBe("done");
      const game = await ann.play.get({ gameId });
      expect(game.status).toBe("complete");
      expect(game.results.map((r) => [r.player_id, r.position, r.raw_score]).sort()).toEqual([[a, 2, 9], [b, 1, 8]].sort());
    });
    it("waits for the seventh day", async () => {
      const { gameId, due } = await round(6, ALL);
      await runWorker(admin);
      expect((await event(due)).status).toBe("queued");
      expect(await status(gameId)).toBe("active");
    });
    it("never finishes a round that stopped short, unless someone asks", async () => {
      const { gameId, due } = await round(30, [["a", "1", 5], ["a", "2", 4], ["b", "1", 4]]);
      await runWorker(admin);
      expect((await event(due)).status).toBe("done");
      expect(await status(gameId)).toBe("active");
      await bob.play.askToFinish({ gameId });
      await askedAgo(gameId, 4);
      await runWorker(admin);
      expect(await status(gameId)).toBe("complete");
    });
    it("finishes one that stopped short for everyone, once asked, on the holes they all played", async () => {
      const { gameId, a, b } = await round(30, [["a", "1", 5], ["b", "1", 4]]);
      await runWorker(admin);
      expect(await status(gameId)).toBe("active");
      await bob.play.askToFinish({ gameId });
      await askedAgo(gameId, 4);
      await runWorker(admin);
      const game = await ann.play.get({ gameId });
      expect(game.status).toBe("complete");
      expect(game.results.map((r) => [r.player_id, r.position, r.raw_score]).sort()).toEqual([[a, 2, 5], [b, 1, 4]].sort());
    });
    it("counts the seven days again from a score that lands while the result is being worked out", async () => {
      const { gameId, a } = await round(8, ALL);
      const rpc = admin.rpc.bind(admin);
      let landed = false;
      vi.spyOn(admin, "rpc").mockImplementation(((name: string, args: object) => {
        if (name !== "finish_game_itself" || landed) return rpc(name, args);
        landed = true;
        return ann.play.setScore({ gameId, playerId: a, label: "2", value: 3, enteredAt: new Date().toISOString() }).then(() => rpc(name, args));
      }) as unknown as typeof admin.rpc);
      await runWorker(admin);
      expect([landed, await status(gameId)]).toEqual([true, "active"]);
    });
  });
});

describe("its door", () => {
  const call = (authorization?: string) => POST(new Request("http://app.test/api/worker", { method: "POST", headers: authorization ? { authorization } : {} }));
  it("opens to the secret alone", async () => {
    vi.stubEnv("WORKER_SECRET", "s3cret");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    const ok = await call("Bearer s3cret");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ dead: expect.any(Number) });
  });
  it("stays shut where no secret is set", async () => {
    vi.stubEnv("WORKER_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    expect((await call("Bearer undefined")).status).toBe(401);
  });
  it("isn't sent to sign in", async () => {
    const at = async (path: string) => (await middleware(new NextRequest(`http://app.test${path}`, { method: "POST" }))).status;
    expect([await at("/api/worker"), await at("/api/places")]).toEqual([200, 307]);
  });
});

describe("the nudge", () => {
  it("does what is due, and never fails the request", async () => {
    const id = await queued("crew_purge", { crewId: randomUUID() });
    await nudgeWorker();
    expect((await event(id)).status).toBe("done");
  });
  it("does nothing where there is no service role key", async () => {
    const id = await queued("crew_purge", { crewId: randomUUID() });
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    await nudgeWorker();
    expect((await event(id)).status).toBe("queued");
    await must(admin.from("events").delete().eq("id", id));
  });
});
