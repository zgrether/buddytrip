import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/worker/route";
import { middleware } from "@/middleware";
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
