import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clientFailingRead } from "@/__tests__/helpers/failingRead";
import { AVATAR_CATEGORIES } from "@/lib/avatarIcons";
import { AVATAR_ICON_COMPONENTS } from "@/lib/avatarIconComponents";
import { PERSON_MARKS } from "@/lib/storedNames";
import { appRouter } from "../router";
import { createCallerFactory } from "../trpc";

/**
 * A person's own account through the app's procedures, on the local stack: name, face, notification settings and
 * devices. Each test uses logins of its own, never the shared ones: this writes the caller's own rows.
 */

const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));
vi.mock("../lib/vapid", () => ({ pushConfigured: () => true, getWebPush: () => ({ sendNotification: sendMock }) }));

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const call = (supabase: SupabaseClient, user: { id: string; email: string } | null) =>
  createCallerFactory(appRouter)({ supabase, user, membershipCache: new Map() });

interface Login {
  id: string;
  email: string;
  client: SupabaseClient;
  api: ReturnType<typeof call>;
}
const made: string[] = [];
async function login(name: string): Promise<Login> {
  const email = `account-${randomUUID()}@example.test`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
  if (error) throw error;
  made.push(data.user.id);
  const client = createClient(URL, ANON, options);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return { id: data.user.id, email, client, api: call(client, { id: data.user.id, email }) };
}
const device = (key = "key") => ({ endpoint: `https://push.test/${randomUUID()}`, p256dh: key, auth: "auth" });

let ann: Login;
let bob: Login;
beforeAll(async () => {
  [ann, bob] = await Promise.all([login("Ann"), login("Bob")]);
});
afterAll(async () => {
  for (const id of made) await admin.auth.admin.deleteUser(id);
});
beforeEach(() => {
  sendMock.mockReset().mockResolvedValue({ statusCode: 201 });
});

describe("your profile", () => {
  it("is your name and face, with the login's email", async () => {
    expect(await bob.api.users.getMe()).toEqual({ id: bob.id, name: "Bob", email: bob.email, avatar_url: null, avatar_icon: null, named: false });
  });

  it("changes your name and face, and nobody else's", async () => {
    expect(await ann.api.users.updateMe({ name: "  Annie " })).toMatchObject({ name: "Annie" });
    expect(await ann.api.users.updateAvatar({ avatarIcon: "trophy" })).toMatchObject({ name: "Annie", avatar_icon: "trophy" });
    expect(await ann.api.users.getMe()).toMatchObject({ name: "Annie", avatar_icon: "trophy" });
    expect(await bob.api.users.getMe()).toMatchObject({ name: "Bob", avatar_icon: null });
    expect(await ann.api.users.updateAvatar({ avatarIcon: null })).toMatchObject({ avatar_icon: null });
  });

  it("refuses a blank name, an unknown icon and nothing to change", async () => {
    await expect(ann.api.users.updateMe({ name: "   " })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(ann.api.users.updateMe({})).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(ann.api.users.updateAvatar({ avatarIcon: "not-an-icon" as "trophy" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("says so when the save reached no row", async () => {
    // Bob's token under Ann's id: the policy hides the row, which is no error from the database.
    const hidden = call(bob.client, { id: ann.id, email: ann.email });
    await expect(hidden.users.updateMe({ name: "Not mine" })).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    await expect(hidden.notifications.setPreference({ key: "chat", enabled: false })).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect((await ann.api.users.getMe()).name).not.toBe("Not mine");
  });

  it("needs a login", async () => {
    await expect(call(createClient(URL, ANON, options), null).users.getMe()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("offers exactly the icons the database stores, each with a drawing", () => {
    const offered = AVATAR_CATEGORIES.flatMap((c) => c.icons.map((i) => i.id));
    expect([...offered].sort()).toEqual([...PERSON_MARKS].sort());
    expect(offered.filter((id) => !AVATAR_ICON_COMPONENTS[id])).toEqual([]);
  });
});

describe("notification settings", () => {
  it("start on, and turning one off keeps the others", async () => {
    const me = await login("Settings");
    expect(Object.values(await me.api.notifications.getPreferences())).not.toContain(false);
    await me.api.notifications.setPreference({ key: "chat", enabled: false });
    await me.api.notifications.setPreference({ key: "news", enabled: false });
    expect(await me.api.notifications.getPreferences()).toMatchObject({ chat: false, news: false, game_results: true });
    await expect(me.api.notifications.setPreference({ key: "nope", enabled: true })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("a failed read is an error, and never erases what was off", async () => {
    const me = await login("Failing");
    await me.api.notifications.setPreference({ key: "chat", enabled: false });
    const failing = call(clientFailingRead(me.client, { table: "account_settings", columns: "notification_prefs" }), me);
    await expect(failing.notifications.getPreferences()).rejects.toThrow("Couldn't check the notification settings");
    await expect(failing.notifications.setPreference({ key: "news", enabled: false })).rejects.toThrow("Couldn't check the notification settings");
    expect(await me.api.notifications.getPreferences()).toMatchObject({ chat: false, news: true });
  });
});

describe("devices", () => {
  it("are saved once each, and turned off one at a time", async () => {
    const [a, b] = [device(), device()];
    const on = async (d: { endpoint: string }) => (await ann.api.notifications.isRegistered({ endpoint: d.endpoint })).registered;
    expect(await on(a)).toBe(false);
    for (const d of [a, a, b]) await ann.api.notifications.subscribe(d);
    const { count } = await admin.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("endpoint", a.endpoint);
    expect(count).toBe(1);
    await ann.api.notifications.unsubscribe({ endpoint: a.endpoint });
    expect([await on(a), await on(b)]).toEqual([false, true]);
    await ann.api.notifications.unsubscribe({ endpoint: a.endpoint });
  });

  it("are nobody else's to see or turn off", async () => {
    const d = device();
    await ann.api.notifications.subscribe(d);
    expect(await bob.api.notifications.isRegistered({ endpoint: d.endpoint })).toEqual({ registered: false });
    await bob.api.notifications.unsubscribe({ endpoint: d.endpoint });
    expect(await ann.api.notifications.isRegistered({ endpoint: d.endpoint })).toEqual({ registered: true });
  });

  it("move to whoever signs in on that browser, and to nobody without its keys", async () => {
    const d = device();
    await ann.api.notifications.subscribe(d);
    await expect(bob.api.notifications.subscribe({ ...d, p256dh: "guess" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await bob.api.notifications.subscribe(d);
    expect(await ann.api.notifications.isRegistered({ endpoint: d.endpoint })).toEqual({ registered: false });
    expect(await bob.api.notifications.isRegistered({ endpoint: d.endpoint })).toEqual({ registered: true });
  });

  it("get a test push with every setting off, which is logged, and a dead one is dropped", async () => {
    const me = await login("Tester");
    await me.api.notifications.subscribe(device());
    await me.api.notifications.setPreference({ key: "game_results", enabled: false });
    const log = () => admin.from("push_send_log").select("id", { count: "exact", head: true }).eq("trigger", "test_send");
    const before = (await log()).count!;
    expect(await me.api.notifications.testSend()).toMatchObject({ sent: 1 });
    expect((await log()).count).toBe(before + 1);

    sendMock.mockRejectedValue({ statusCode: 410 });
    expect(await me.api.notifications.testSend()).toMatchObject({ sent: 0, removedDead: 1 });
    const { count } = await admin.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("account_id", me.id);
    expect(count).toBe(0);
  });
});

describe("deleting your account", () => {
  const crewOf = (l: Login, name: string) => l.api.crews.create({ name });
  const join = async (crewId: string, l: Login, name: string) => {
    const { data, error } = await admin.from("people").insert({ crew_id: crewId, account_id: l.id, name, state: "member" }).select("id").single();
    if (error) throw error;
    return data.id as string;
  };
  const exists = async (l: Login) => (await admin.auth.admin.getUserById(l.id)).data.user !== null;

  it("says what stands in the way, refuses with the crew's name, and works once it's sorted", async () => {
    const [zed, yan] = await Promise.all([login("Zed"), login("Yan")]);
    const { id: crew } = await crewOf(zed, "Night Owls");
    const { id: solo } = await crewOf(zed, "Just Me");
    const yans = await join(crew, yan, "Yan");
    expect(await zed.api.users.deletionPreview()).toEqual({ needsAdmin: [{ id: crew, name: "Night Owls" }], crewsGo: [{ id: solo, name: "Just Me" }], gamesGo: 0 });
    await expect(zed.api.users.deleteMe()).rejects.toMatchObject({ code: "CONFLICT", message: "Night Owls needs another admin. Make someone else an admin first." });
    expect(await exists(zed)).toBe(true);

    await zed.api.people.setRole({ personId: yans, role: "admin" });
    expect(await zed.api.users.deleteMe()).toEqual({ ok: true });
    expect(await exists(zed)).toBe(false);
    const { data: left } = await admin.from("people").select("name, state, account_id").eq("crew_id", crew).eq("name", "Zed");
    expect(left).toEqual([{ name: "Zed", state: "former", account_id: null }]);
    const { data: gone } = await admin.from("crews").select("deleted_at").eq("id", solo).single();
    expect(gone?.deleted_at).not.toBeNull();
    await admin.from("crews").delete().in("id", [crew, solo]);
  });

  it("gives the reason when they become the only admin after the check", async () => {
    const [zed, yan] = await Promise.all([login("Zed"), login("Yan")]);
    const { id: crew } = await crewOf(zed, "Night Owls");
    await join(crew, yan, "Yan");
    // The first answer is from before; the ones after it are the database's.
    const stale = Object.create(zed.client) as SupabaseClient;
    let asked = 0;
    stale.rpc = ((...a: Parameters<SupabaseClient["rpc"]>) =>
      a[0] === "my_deletion" && asked++ === 0
        ? Promise.resolve({ data: { needsAdmin: [], crewsGo: [], gamesGo: 0 }, error: null })
        : zed.client.rpc(...a)) as SupabaseClient["rpc"];
    await expect(call(stale, zed).users.deleteMe()).rejects.toMatchObject({ code: "CONFLICT", message: expect.stringContaining("Night Owls") });
    expect(asked).toBe(2);
    expect(await exists(zed)).toBe(true);
    await admin.from("crews").delete().eq("id", crew);
  });

  it("deletes nothing when the check fails, or without the server's key", async () => {
    const me = await login("Kept");
    const broken = Object.create(me.client) as SupabaseClient;
    broken.rpc = (() => Promise.resolve({ data: null, error: { code: "57014", message: "timeout" } })) as unknown as SupabaseClient["rpc"];
    await expect(call(broken, me).users.deleteMe()).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    try {
      await expect(me.api.users.deleteMe()).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    } finally {
      vi.unstubAllEnvs();
    }
    expect(await exists(me)).toBe(true);
  });

  it("needs a login", async () => {
    await expect(call(createClient(URL, ANON, options), null).users.deleteMe()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
