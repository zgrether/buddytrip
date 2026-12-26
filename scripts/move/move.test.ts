import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import tls from "node:tls";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { databaseUrl } from "../../src/__tests__/db/guardTemplate";
import { PERSON_MARKS } from "../../src/lib/storedNames";
import { applyPlan, moveLogins, readMarks, readV1, verify } from "./db.mjs";
import { pgConfig, resolveTargets } from "./move.mjs";
import { buildPlan, CREWS, DROPPED_ICONS, personId, uuidV5 } from "./plan.mjs";

/**
 * The move, part 1 (P1-26), against a small made-up v1: a second database on the local stack with v1's five
 * tables and invented people. The target is the local stack's own database, because logins go in through the
 * admin API; every row this file makes has an id from the lists below and is deleted at the end.
 */

const V1_DB = "move_v1_fixture";
const u = (n: number) => `0c000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const OWNER_A = u(1), OWNER_A2 = u(2), GOOGLE = u(3), EXCLUDED = u(4), OWNER_B = u(5), NO_TRIP = u(6), ORPHAN_LOGIN = u(7);
const GUEST_EMAIL = "ghost-0c01", GUEST_NAME = "ghost-0c02", DELETED = "ghost-0c03";
const LOGINS = [OWNER_A, OWNER_A2, GOOGLE, EXCLUDED, OWNER_B, NO_TRIP, ORPHAN_LOGIN];
const CREW_A = "0c0c0000-0000-4000-8000-00000000000a", CREW_B = "0c0c0000-0000-4000-8000-00000000000b";
const TEST_CREWS = [
  { key: "a", id: CREW_A, name: "Move test A", trips: ["0caa0001", "0caa0002"], admins: 2 },
  { key: "b", id: CREW_B, name: "Move test B", trips: ["0cbb0001"], admins: 1 },
];
const PASSWORD = "Move-fixture-1!"; // local stack only

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, options);
const target = new pg.Client({ connectionString: databaseUrl("postgres") });
const v1 = new pg.Client({ connectionString: databaseUrl(V1_DB) });
const exclude = new Set([EXCLUDED]);

type Plan = ReturnType<typeof buildPlan>;
let marks: string[];
const plan = async (crews = TEST_CREWS): Promise<Plan> => buildPlan(await readV1(v1, crews), { crews, exclude, marks });
const count = async (sql: string, params: unknown[] = []) => (await target.query(`SELECT count(*)::int AS n FROM ${sql}`, params)).rows[0].n as number;

async function wipeTarget() {
  await target.query("DELETE FROM public.crews WHERE id = ANY($1::uuid[])", [[CREW_A, CREW_B]]);
  await target.query("DELETE FROM auth.users WHERE id = ANY($1::uuid[])", [LOGINS]);
}

beforeAll(async () => {
  await target.connect();
  await target.query(`DROP DATABASE IF EXISTS ${V1_DB} WITH (FORCE)`);
  await target.query(`CREATE DATABASE ${V1_DB} TEMPLATE template0`);
  const { rows: [{ hash }] } = await target.query("SELECT extensions.crypt($1, extensions.gen_salt('bf', 10)) AS hash", [PASSWORD]);
  await v1.connect();
  await v1.query(`
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, encrypted_password text, email_confirmed_at timestamptz);
    CREATE TABLE public.users (id text PRIMARY KEY, name text NOT NULL, email text UNIQUE, is_guest boolean NOT NULL DEFAULT false,
      avatar_url text, avatar_icon text, notification_prefs jsonb NOT NULL DEFAULT '{}', deleted_at timestamptz);
    CREATE TABLE public.trips (id text PRIMARY KEY);
    CREATE TABLE public.trip_members (trip_id text, user_id text, role text, nickname text, joined_at timestamptz, PRIMARY KEY (trip_id, user_id));
    CREATE TABLE public.games (id text PRIMARY KEY, trip_id text);
    CREATE TABLE public.game_participants (game_id text, user_id text);
    INSERT INTO public.trips VALUES ('0caa0001-t1'), ('0caa0002-t2'), ('0cbb0001-t3'), ('0ccc0001-not-carried');
    INSERT INTO public.games VALUES ('g1', '0caa0001-t1'), ('g2', '0caa0002-t2'), ('g3', '0ccc0001-not-carried');
    INSERT INTO public.game_participants VALUES ('g1', '${GUEST_NAME}'), ('g2', '${GUEST_NAME}'), ('g3', '${GUEST_NAME}'), ('g1', '${OWNER_A}');
  `);
  const user = (id: string, name: string, email: string | null, more: Record<string, unknown> = {}) =>
    v1.query(
      `INSERT INTO public.users (id, name, email, is_guest, avatar_url, avatar_icon, notification_prefs, deleted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, name, email, more.guest ?? false, more.url ?? null, more.icon ?? null, JSON.stringify(more.prefs ?? {}), more.deleted ?? null]);
  const login = (id: string, email: string, confirmed = true, password: string | null = hash) =>
    v1.query("INSERT INTO auth.users VALUES ($1, $2, $3, $4)", [id, email, password, confirmed ? "2026-01-01" : null]);
  const on = (trip: string, id: string, role: string, joined: string, nickname: string | null = null) =>
    v1.query("INSERT INTO public.trip_members VALUES ($1, $2, $3, $4, $5)", [trip, id, role, nickname, joined]);

  await user(OWNER_A, "Ada Fixture", "Ada@move.test", { icon: "leaf2", prefs: { news: false }, url: "https://x.supabase.co/storage/v1/object/public/a.png" });
  await user(OWNER_A2, "Ben Fixture", "ben@move.test", { icon: "trophy" });
  await user(GOOGLE, "Cy Fixture", "cy@move.test", { icon: "hand-rock" });
  await user(EXCLUDED, "Test Account", "test@move.test");
  await user(OWNER_B, "Dee Fixture", "dee@move.test");
  await user(NO_TRIP, "Eli Fixture", "eli@move.test");
  await user(GUEST_EMAIL, "Flo Fixture", "Flo@Move.Test", { guest: true });
  await user(GUEST_NAME, "Placeholder", null, { guest: true });
  await user(DELETED, "Gone Fixture", null, { guest: true, deleted: "2026-05-01" });
  await login(OWNER_A, "Ada@move.test");
  await login(OWNER_A2, "ben@move.test");
  await login(GOOGLE, "cy@move.test", false, null);
  await login(EXCLUDED, "test@move.test");
  await login(OWNER_B, "dee@move.test");
  await login(NO_TRIP, "eli@move.test");
  await login(ORPHAN_LOGIN, "never@move.test", false);

  await on("0caa0001-t1", OWNER_A, "Owner", "2023-03-01");
  await on("0caa0002-t2", OWNER_A, "Organizer", "2024-03-01");
  await on("0caa0001-t1", OWNER_A2, "Member", "2023-03-05");
  await on("0caa0002-t2", OWNER_A2, "Owner", "2024-03-02", "Deuce");
  await on("0cbb0001-t3", OWNER_A2, "Member", "2025-09-01");
  await on("0caa0002-t2", GOOGLE, "Organizer", "2024-03-03");
  await on("0caa0002-t2", EXCLUDED, "Member", "2024-03-04");
  await on("0caa0001-t1", GUEST_EMAIL, "Member", "2023-03-06");
  await on("0caa0001-t1", GUEST_NAME, "Member", "2023-03-07");
  await on("0caa0001-t1", DELETED, "Member", "2023-03-08");
  await on("0cbb0001-t3", OWNER_B, "Owner", "2025-08-30");
  await on("0ccc0001-not-carried", NO_TRIP, "Owner", "2025-01-01");

  marks = await readMarks(target);
  await wipeTarget();
});

afterAll(async () => {
  await wipeTarget();
  await v1.end();
  await target.query(`DROP DATABASE IF EXISTS ${V1_DB} WITH (FORCE)`);
  await target.end();
});

describe("what the plan decides", () => {
  it("the icons it accepts are the app's own list", () => {
    expect([...marks].sort()).toEqual([...PERSON_MARKS].sort());
    for (const icon of DROPPED_ICONS) expect(marks).not.toContain(icon);
  });

  it("counts who moves and who is left, per crew", async () => {
    const p = await plan();
    expect(p.stops).toEqual([]);
    expect(p.counts.crews.a).toEqual({ people: 4, members: 3, invited: 1, admins: 2, noEmail: 1, excluded: 1, deleted: 1 });
    expect(p.counts.crews.b).toEqual({ people: 2, members: 2, invited: 0, admins: 1, noEmail: 0, excluded: 0, deleted: 0 });
    expect(p.counts).toMatchObject({
      logins: 4, accountsOnNoCarriedTrip: 1, accountsExcluded: 1, loginsWithoutAccountRow: 1,
      iconsCleared: 2, avatarUrlsOnV1Storage: 1, noEmailSeatsForPart2: 2,
    });
  });

  it("an account is a member, an email without one is invited, an owner is an admin", async () => {
    const people = (await plan()).people.filter((x) => x.crewId === CREW_A);
    const by = (id: string) => people.find((x) => x.v1Id === id)!;
    expect(by(OWNER_A)).toMatchObject({ state: "member", role: "admin", accountId: OWNER_A, email: null });
    expect(by(GOOGLE)).toMatchObject({ state: "member", role: "member" }); // v1's Organizer is a trip's, for part 2
    expect(by(GUEST_EMAIL)).toMatchObject({ state: "pending", role: "member", accountId: null, email: "flo@move.test" });
    expect(people.map((x) => x.v1Id)).not.toContain(GUEST_NAME);
    expect(people.map((x) => x.v1Id)).not.toContain(EXCLUDED);
    expect(people.map((x) => x.v1Id)).not.toContain(DELETED);
  });

  it("one person in two crews is two people and one login, named and dated per crew", async () => {
    const p = await plan();
    const rows = p.people.filter((x) => x.v1Id === OWNER_A2);
    expect(rows.map((x) => [x.crew, x.name, x.role, new Date(x.createdAt).toISOString().slice(0, 10)])).toEqual([
      ["a", "Deuce", "admin", "2023-03-05"],
      ["b", "Ben Fixture", "member", "2025-09-01"],
    ]);
    expect(p.logins.filter((l) => l.id === OWNER_A2)).toHaveLength(1);
  });

  it("ids never change: the same crew and v1 id give the same person id", () => {
    expect(personId(CREW_A, OWNER_A)).toBe(personId(CREW_A, OWNER_A));
    expect(personId(CREW_A, OWNER_A)).not.toBe(personId(CREW_B, OWNER_A));
    // RFC 4122's own example, so the ids are standard and part 2 can make them in any language.
    expect(uuidV5("www.example.com", "6ba7b810-9dad-11d1-80b4-00c04fd430c8")).toBe("2ed6657d-e927-568b-95e1-2665a8aea6a2");
    expect(new Set(CREWS.map((c) => c.id)).size).toBe(CREWS.length);
  });

  it("stops unless each crew has exactly its admins (D23)", async () => {
    const crews = [{ ...TEST_CREWS[0], admins: 1 }, { ...TEST_CREWS[1], admins: 2 }];
    expect((await plan(crews)).stops).toEqual(["a: 2 admins, expected exactly 1 (D23)", "b: 1 admins, expected exactly 2 (D23)"]);
  });

  it("stops on an icon it does not know, a trip it cannot find, and one email twice in a crew", async () => {
    const v1Data = await readV1(v1, TEST_CREWS);
    const withIcon = structuredClone(v1Data);
    withIcon.users.find((x: { id: string }) => x.id === OWNER_B).avatar_icon = "unicorn";
    expect(buildPlan(withIcon, { crews: TEST_CREWS, exclude, marks }).stops).toEqual([`account ${OWNER_B}: an icon the new app does not have`]);

    const crews = [TEST_CREWS[0], { ...TEST_CREWS[1], trips: ["0cdd9999"] }];
    expect((await plan(crews)).stops).toContain("trip 0cdd9999: 0 trips match, expected 1");

    const twice = structuredClone(v1Data);
    twice.users.find((x: { id: string }) => x.id === GUEST_EMAIL).email = " ADA@move.test ";
    expect(buildPlan(twice, { crews: TEST_CREWS, exclude, marks }).stops).toHaveLength(1);
  });

  it("refuses a v1 that is not the shape it reads, and never writes to it", async () => {
    await v1.query("ALTER TABLE public.trip_members RENAME COLUMN nickname TO nick");
    await expect(readV1(v1, TEST_CREWS)).rejects.toThrow("missing: public.trip_members.nickname");
    await v1.query("ALTER TABLE public.trip_members RENAME COLUMN nick TO nickname");
  });

  it("reads v1 inside one read-only transaction, with SELECT and nothing else", async () => {
    const sent: string[] = [];
    const spy = { query: (sql: string, params?: unknown[]) => (sent.push(sql.trim()), v1.query(sql, params)) };
    await readV1(spy, TEST_CREWS);
    expect(sent[0]).toBe("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    expect(sent.at(-1)).toBe("ROLLBACK");
    expect(sent.slice(1, -1).every((q) => q.startsWith("SELECT"))).toBe(true);
    // What that first statement buys: the database itself refuses a write.
    await v1.query(sent[0]);
    await expect(v1.query("DELETE FROM public.users")).rejects.toThrow(/read-only transaction/);
    await v1.query("ROLLBACK");
  });
});

describe("where it may run", () => {
  const env = {
    MOVE_V1_DB_URL: "postgresql://x@db.nezhuwyfirrbmyojpiyx.supabase.co:5432/postgres",
    MOVE_TARGET_DB_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
    MOVE_TARGET_API_URL: "http://127.0.0.1:54321",
    MOVE_TARGET_SERVICE_KEY: "k",
  };
  const pmdf = { MOVE_TARGET_DB_URL: "postgresql://x@db.rvmzwmvrdurzoblqplll.supabase.co:5432/postgres", MOVE_TARGET_API_URL: "https://rvmzwmvrdurzoblqplll.supabase.co" };
  it("the local stack, with no flag", () => expect(resolveTargets(env, []).db).toBe(env.MOVE_TARGET_DB_URL));
  it("PMDF only when the run says so", () => {
    expect(() => resolveTargets({ ...env, ...pmdf }, [])).toThrow("is not the local stack");
    expect(resolveTargets({ ...env, ...pmdf }, ["--target=pmdf"]).api).toBe(pmdf.MOVE_TARGET_API_URL);
  });
  it("never v1, never anything else, never one database as both", () => {
    expect(() => resolveTargets({ ...env, MOVE_TARGET_DB_URL: env.MOVE_V1_DB_URL }, ["--target=pmdf"])).toThrow("REFUSING");
    expect(() => resolveTargets({ ...env, MOVE_TARGET_API_URL: "https://nezhuwyfirrbmyojpiyx.supabase.co" }, ["--target=pmdf"])).toThrow("points at v1");
    expect(() => resolveTargets({ ...env, MOVE_TARGET_API_URL: "https://other.supabase.co" }, ["--target=pmdf"])).toThrow("neither the local stack nor PMDF");
    expect(() => resolveTargets({ ...env, MOVE_V1_DB_URL: env.MOVE_TARGET_DB_URL }, [])).toThrow("the same database");
    expect(() => resolveTargets({ ...env, MOVE_TARGET_SERVICE_KEY: "" }, [])).toThrow("MOVE_TARGET_SERVICE_KEY is not set");
    expect(() => resolveTargets({ ...env, ...pmdf, MOVE_TARGET_API_URL: "http://rvmzwmvrdurzoblqplll.supabase.co" }, ["--target=pmdf"])).toThrow("not local and not https");
  });
});

/**
 * Any database that is not on this machine is reached over TLS, checked against the CA certificate, or not at
 * all. The server here is a stand-in that speaks the first step of Postgres's protocol on 127.0.0.2, which is
 * this machine but not a host the script counts as local.
 */
describe("connections that leave this machine", () => {
  const HOST = "127.0.0.2";
  const SSL_REQUEST = 80877103;
  const dir = mkdtempSync(join(tmpdir(), "move-tls-"));
  const file = (name: string) => join(dir, name);
  const openssl = (...args: string[]) => execFileSync("openssl", args, { cwd: dir, stdio: "pipe" });
  const hasOpenssl = (() => { try { execFileSync("openssl", ["version"], { stdio: "pipe" }); return true; } catch { return false; } })();
  let server: net.Server;
  const sockets = new Set<net.Socket>();
  let port: number;
  let mode: "refuse" | "right" | "wrong-name" | "unknown-ca";
  let seen: { first: number | null; secured: boolean };

  beforeAll(async () => {
    if (hasOpenssl) {
      const ca = (name: string) => openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", `/CN=${name}`, "-keyout", `${name}.key`, "-out", `${name}.crt`);
      const leaf = (name: string, signer: string, san: string) => {
        openssl("req", "-newkey", "rsa:2048", "-nodes", "-subj", `/CN=${name}`, "-keyout", `${name}.key`, "-out", `${name}.csr`);
        writeFileSync(file(`${name}.ext`), `subjectAltName=${san}\n`);
        openssl("x509", "-req", "-in", `${name}.csr`, "-CA", `${signer}.crt`, "-CAkey", `${signer}.key`, "-CAcreateserial", "-days", "2", "-extfile", `${name}.ext`, "-out", `${name}.crt`);
      };
      ca("ca"); ca("other-ca");
      leaf("right", "ca", `IP:${HOST}`);
      leaf("wrong-name", "ca", "DNS:elsewhere.example");
      leaf("unknown-ca", "other-ca", `IP:${HOST}`);
    } else writeFileSync(file("ca.crt"), "-----BEGIN CERTIFICATE-----\n");
    server = net.createServer((socket) => {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.once("data", (data) => {
        seen.first = data.readInt32BE(4);
        if (seen.first !== SSL_REQUEST || mode === "refuse") return void socket.end("N");
        socket.write("S");
        const secure = new tls.TLSSocket(socket, {
          isServer: true,
          secureContext: tls.createSecureContext({ key: readFileSync(file(`${mode}.key`)), cert: readFileSync(file(`${mode}.crt`)) }),
        });
        secure.on("error", () => {});
        secure.on("secure", () => { seen.secured = true; secure.end(); });
      });
    });
    await new Promise<void>((done) => server.listen(0, HOST, done));
    port = (server.address() as net.AddressInfo).port;
  });
  afterAll(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((done) => server.close(done));
    rmSync(dir, { recursive: true, force: true });
  });

  const env = () => ({ MOVE_SUPABASE_CA: file("ca.crt") });
  // The string as Supabase hands it out, and one that asks for no TLS: both must end up the same.
  const urls = () => [`postgresql://u:p@${HOST}:${port}/postgres`, `postgresql://u:p@${HOST}:${port}/postgres?sslmode=disable&ssl=false`];
  const attempt = async (as: typeof mode, url: string) => {
    mode = as;
    seen = { first: null, secured: false };
    const client = new pg.Client(pgConfig(url, env()));
    client.on("error", () => {});
    const error: Error = await client.connect().then(() => new Error("connected"), (e) => e);
    await client.end().catch(() => {});
    return error.message;
  };

  it("the local stack is plain; anything else carries the certificate and checks it", () => {
    expect(pgConfig("postgresql://postgres:postgres@127.0.0.1:54322/postgres", {})).toEqual({ connectionString: "postgresql://postgres:postgres@127.0.0.1:54322/postgres" });
    const far = pgConfig("postgresql://postgres.ref:p%40ss@aws-0-us-east-1.pooler.supabase.com:5432/postgres?sslmode=disable", env());
    expect(far.ssl).toEqual({ ca: readFileSync(file("ca.crt"), "utf8"), rejectUnauthorized: true });
    expect(far.connectionString).toBe("postgresql://postgres.ref:p%40ss@aws-0-us-east-1.pooler.supabase.com:5432/postgres");
  });

  it("refuses to run without the certificate", () => {
    const far = "postgresql://u:p@aws-0-us-east-1.pooler.supabase.com:5432/postgres";
    expect(() => pgConfig(far, {})).toThrow("is not local and MOVE_SUPABASE_CA is not set");
    expect(() => pgConfig(far, { MOVE_SUPABASE_CA: file("missing.crt") })).toThrow(/ENOENT/);
    expect(() => pgConfig(far, env(), () => "not a certificate")).toThrow("is not a certificate");
  });

  it("asks for TLS first whatever the string says, and never goes on without it", async () => {
    for (const url of urls()) {
      expect(await attempt("refuse", url)).toBe("The server does not support SSL connections");
      expect(seen).toEqual({ first: SSL_REQUEST, secured: false });
    }
  });

  it.skipIf(!hasOpenssl)("goes on only when the certificate is from the CA and for this host", async () => {
    for (const url of urls()) {
      expect(await attempt("unknown-ca", url)).toMatch(/self-signed certificate in certificate chain|unable to verify the first certificate/);
      expect(seen.secured).toBe(false);
      expect(await attempt("wrong-name", url)).toMatch(/does not match certificate's altnames/);
      expect(seen.secured).toBe(false);
      // The right certificate: TLS is agreed, and only then does the stand-in hang up.
      expect(await attempt("right", url)).not.toMatch(/certificate|SSL/);
      expect(seen).toEqual({ first: SSL_REQUEST, secured: true });
    }
  });
});

describe("the run", () => {
  // The run's order is shuffled, so each case starts from its own state: nothing moved, or everything moved.
  const moved = async () => {
    await wipeTarget();
    const p = await plan();
    await moveLogins(admin, target, p);
    await applyPlan(target, p);
    return p;
  };

  it("a failure after the login step leaves logins only, and a rerun finishes the job", async () => {
    await wipeTarget();
    const good = await plan();
    const bad = structuredClone(good);
    bad.people.find((x: { state: string }) => x.state === "pending")!.email = "not-an-email";

    expect(await moveLogins(admin, target, bad)).toEqual({ created: 4, skipped: 0 });
    await expect(applyPlan(target, bad)).rejects.toThrow("that is not an email address");
    expect(await count("auth.users WHERE id = ANY($1::uuid[])", [LOGINS])).toBe(4);
    expect(await count("public.crews WHERE id = ANY($1::uuid[])", [[CREW_A, CREW_B]])).toBe(0);
    expect(await count("public.people WHERE crew_id = ANY($1::uuid[])", [[CREW_A, CREW_B]])).toBe(0);
    expect(await count("public.accounts WHERE id = $1 AND display_name = 'Ada Fixture' AND updated_at = created_at", [OWNER_A])).toBe(1);

    expect(await moveLogins(admin, target, good)).toEqual({ created: 0, skipped: 4 });
    expect(await applyPlan(target, good)).toEqual({ accounts: 4, settings: 1, crews: 2, people: 6, contacts: 1 });
    expect(await verify(target, good, { exclude })).toEqual([]);
  });

  it("apply before the login step refuses, and writes nothing", async () => {
    await wipeTarget();
    await expect(applyPlan(target, await plan())).rejects.toThrow("4 logins are not in the new database; the login step has not finished");
    expect(await count("public.crews WHERE id = ANY($1::uuid[])", [[CREW_A, CREW_B]])).toBe(0);
  });

  it("a second run writes nothing", async () => {
    const p = await moved();
    expect(await moveLogins(admin, target, p)).toEqual({ created: 0, skipped: 4 });
    expect(await applyPlan(target, p)).toEqual({ accounts: 0, settings: 0, crews: 0, people: 0, contacts: 0 });
  });

  it("a login keeps its id, its password and v1's confirmed state; nobody is confirmed by the move", async () => {
    await moved();
    const { data, error } = await anon.auth.signInWithPassword({ email: "ada@move.test", password: PASSWORD });
    expect(error).toBeNull();
    expect(data.user!.id).toBe(OWNER_A);
    const { rows } = await target.query(
      "SELECT id::text, email_confirmed_at IS NOT NULL AS confirmed FROM auth.users WHERE id = ANY($1::uuid[]) ORDER BY id", [[OWNER_A, GOOGLE]]);
    expect(rows).toEqual([{ id: OWNER_A, confirmed: true }, { id: GOOGLE, confirmed: false }]);
  });

  it("Leaf and Rock arrive with no icon; another icon, the photo and the settings arrive as they were", async () => {
    await moved();
    const { rows } = await target.query(
      `SELECT a.id::text, a.display_name, a.avatar_mark, a.avatar_url IS NOT NULL AS photo, s.notification_prefs
         FROM public.accounts a JOIN public.account_settings s ON s.account_id = a.id
        WHERE a.id = ANY($1::uuid[]) ORDER BY a.id`, [[OWNER_A, OWNER_A2, GOOGLE]]);
    expect(rows).toEqual([
      { id: OWNER_A, display_name: "Ada Fixture", avatar_mark: null, photo: true, notification_prefs: { news: false } },
      { id: OWNER_A2, display_name: "Ben Fixture", avatar_mark: "trophy", photo: false, notification_prefs: {} },
      { id: GOOGLE, display_name: "Cy Fixture", avatar_mark: null, photo: false, notification_prefs: {} },
    ]);
  });

  it("the crews hold exactly the people with an email, and nobody left behind has a login", async () => {
    await moved();
    const { rows } = await target.query(
      `SELECT c.name AS crew, p.name, p.state, p.role, p.created_at::date::text AS since, pc.email, p.invited_at
         FROM public.people p JOIN public.crews c ON c.id = p.crew_id LEFT JOIN public.person_contacts pc ON pc.person_id = p.id
        WHERE p.crew_id = ANY($1::uuid[]) ORDER BY c.name, p.created_at`, [[CREW_A, CREW_B]]);
    expect(rows).toEqual([
      { crew: "Move test A", name: "Ada Fixture", state: "member", role: "admin", since: "2023-03-01", email: null, invited_at: null },
      { crew: "Move test A", name: "Deuce", state: "member", role: "admin", since: "2023-03-05", email: null, invited_at: null },
      { crew: "Move test A", name: "Flo Fixture", state: "pending", role: "member", since: "2023-03-06", email: "flo@move.test", invited_at: null },
      { crew: "Move test A", name: "Cy Fixture", state: "member", role: "member", since: "2024-03-03", email: null, invited_at: null },
      { crew: "Move test B", name: "Dee Fixture", state: "member", role: "admin", since: "2025-08-30", email: null, invited_at: null },
      { crew: "Move test B", name: "Ben Fixture", state: "member", role: "member", since: "2025-09-01", email: null, invited_at: null },
    ]);
    expect(await count("auth.users WHERE id = ANY($1::uuid[])", [[EXCLUDED, NO_TRIP, ORPHAN_LOGIN]])).toBe(0);
  });

  it("a rerun never undoes what someone changed after the move", async () => {
    const p = await moved();
    await target.query("UPDATE public.accounts SET display_name = 'Ada Renamed', avatar_mark = 'star' WHERE id = $1", [OWNER_A]);
    expect((await applyPlan(target, p)).accounts).toBe(0);
    expect(await count("public.accounts WHERE id = $1 AND display_name = 'Ada Renamed' AND avatar_mark = 'star'", [OWNER_A])).toBe(1);
  });

  it("the checks see a missing person, a changed admin, a lost password, a confirmed email and a stray login", async () => {
    const p = await moved();
    const run = async (breakIt: string, params: unknown[], mend: string) => {
      await target.query(breakIt, params);
      const failed = await verify(target, p, { exclude });
      await target.query(mend, params);
      return failed.join("\n");
    };
    const flo = personId(CREW_A, GUEST_EMAIL);
    expect(await run("DELETE FROM public.people WHERE id = $1", [flo], "SELECT $1::uuid"))
      .toBe(`a: 3 people, v1 has 4\na: person ${flo} is missing\na second run would write 2 rows`);
    await applyPlan(target, p);
    expect(await verify(target, p, { exclude })).toEqual([]);

    expect(await run("UPDATE public.people SET role = 'admin' WHERE id = $1", [personId(CREW_A, GOOGLE)], "UPDATE public.people SET role = 'member' WHERE id = $1"))
      .toBe("a: the admins are not the owners of its trips");
    expect(await run("UPDATE auth.users SET encrypted_password = 'x' WHERE id = $1", [OWNER_B], "SELECT $1::uuid")).toBe(`login ${OWNER_B} does not have v1's password`);
    await target.query("UPDATE auth.users SET encrypted_password = $2 WHERE id = $1", [OWNER_B, p.logins.find((l) => l.id === OWNER_B)!.passwordHash]);
    expect(await run("UPDATE auth.users SET email_confirmed_at = now() WHERE id = $1", [GOOGLE], "UPDATE auth.users SET email_confirmed_at = NULL WHERE id = $1"))
      .toBe(`login ${GOOGLE}: confirmed is true, v1 says false`);

    await admin.auth.admin.createUser({ id: NO_TRIP, email: "eli@move.test" });
    expect((await verify(target, p, { exclude })).join()).toBe("1 logins that were to be left behind are in the new database");
    await target.query("DELETE FROM auth.users WHERE id = $1", [NO_TRIP]);
    expect(await verify(target, p, { exclude })).toEqual([]);
  });
});
