import { randomUUID } from "node:crypto";
import { Client, types as pgTypes, type QueryResult } from "pg";
import { expect, it } from "vitest";
import { databaseUrl, GUARD_PREFIX, TEMPLATE } from "./guardTemplate";

/**
 * A database of its own for one access-rule test, and the means to break a rule on purpose.
 *
 * Every statement commits, as a request's does: a refusal that only happens at commit is missed inside a
 * transaction that is rolled back. `as(login, …)` runs as PostgREST would, as `authenticated` with that
 * login's claims.
 */

export interface Login {
  id: string;
  name: string;
  email: string;
}
type Row = Record<string, unknown>;

// Counts and numerics as numbers; dates as the database wrote them.
const AS_NUMBER = new Set([20, 1700]);
const AS_TEXT = new Set([1082, 1184]);
const types = {
  getTypeParser(oid: number, format?: "text" | "binary") {
    if (AS_NUMBER.has(oid)) return Number;
    if (AS_TEXT.has(oid)) return String;
    return pgTypes.getTypeParser(oid, format as "text");
  },
};

export class GuardDb {
  private constructor(
    readonly name: string,
    private readonly main: Client,
  ) {}

  static async create(): Promise<GuardDb> {
    const name = GUARD_PREFIX + randomUUID().replace(/-/g, "");
    await maintenance(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE}`);
    return new GuardDb(name, await connect(name));
  }

  /** A database that is already there. */
  static async open(name: string): Promise<GuardDb> {
    return new GuardDb(name, await connect(name));
  }
  close(): Promise<void> {
    return this.main.end();
  }

  async drop(): Promise<void> {
    await this.close();
    await maintenance(`DROP DATABASE IF EXISTS ${this.name} WITH (FORCE)`);
  }

  /** As the owner of the schema: fixtures, and looking at what is really there. */
  async sql<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T[]> {
    return (await this.main.query<T>(text, params)).rows;
  }
  async one<T = unknown>(text: string, params: unknown[] = []): Promise<T> {
    const rows = await this.sql(text, params);
    if (rows.length !== 1) throw new Error(`expected one row, got ${rows.length}: ${text}`);
    return Object.values(rows[0])[0] as T;
  }

  /** As a login, in one transaction. An array runs its statements together, and returns the last one's result. */
  as(login: Login, text: string | string[], params: unknown[] = []): Promise<QueryResult<Row>> {
    return request(this.main, "authenticated", { sub: login.id, role: "authenticated", email: login.email }, text, params);
  }
  /** The worker: the service role, with no login. */
  service(text: string | string[], params: unknown[] = []): Promise<QueryResult<Row>> {
    return request(this.main, "service_role", { role: "service_role" }, text, params);
  }
  anon(text: string, params: unknown[] = []): Promise<QueryResult<Row>> {
    return request(this.main, "anon", { role: "anon" }, text, params);
  }
  async rowsAs<T extends Row = Row>(login: Login, text: string, params: unknown[] = []): Promise<T[]> {
    return (await this.as(login, text, params)).rows as T[];
  }
  async oneAs<T = unknown>(login: Login, text: string, params: unknown[] = []): Promise<T> {
    const { rows } = await this.as(login, text, params);
    if (rows.length !== 1) throw new Error(`expected one row, got ${rows.length}: ${text}`);
    return Object.values(rows[0])[0] as T;
  }

  /** The same database on a connection nothing has used. */
  async fresh<T>(work: (db: GuardDb) => Promise<T>): Promise<T> {
    const client = await connect(this.name);
    try {
      return await work(new GuardDb(this.name, client));
    } finally {
      await client.end();
    }
  }

  /**
   * Two requests at the same moment. The first does its work and holds it uncommitted, checks at commit
   * included; the second starts, and either finishes or waits for the first; then both commit.
   */
  async together(first: [Login | "worker", string], second: [Login | "worker", string]): Promise<[string, string]> {
    const [a, b] = [await connect(this.name), await connect(this.name)];
    const begin = async (client: Client, login: Login | "worker") => {
      await client.query("BEGIN");
      await client.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify(login === "worker" ? { role: "service_role" } : { sub: login.id, role: "authenticated" })]);
      await client.query(`SET LOCAL ROLE ${login === "worker" ? "service_role" : "authenticated"}`);
    };
    const act = async (client: Client, text: string) => {
      await client.query(text);
      await client.query("SET CONSTRAINTS ALL IMMEDIATE");
    };
    try {
      await begin(a, first[0]);
      await begin(b, second[0]);
      const pid = (await b.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0].pid;
      const one = await refusal(act(a, first[1]));
      let done = false;
      const two = refusal(act(b, second[1])).finally(() => (done = true));
      while (!done && !(await this.one<boolean>("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid = $1 AND wait_event_type = 'Lock')", [pid])))
        await new Promise((r) => setTimeout(r, 5));
      await a.query("COMMIT");
      const result: [string, string] = [one, await two];
      await b.query("COMMIT");
      return result;
    } finally {
      await a.end();
      await b.end();
    }
  }

  async login(name: string, confirmed = true): Promise<Login> {
    const id = randomUUID();
    const email = `${name.toLowerCase().replace(/\W+/g, ".")}@guard.test`;
    await this.sql(
      `INSERT INTO auth.users (id, aud, role, email, raw_user_meta_data, raw_app_meta_data, email_confirmed_at, created_at, updated_at)
       VALUES ($1, 'authenticated', 'authenticated', $2, jsonb_build_object('name', $3::text), '{}', CASE WHEN $4 THEN now() END, now(), now())`,
      [id, email, name, confirmed],
    );
    return { id, name, email };
  }

  /** Break a function: swap text in its stored source. Throws unless `from` is there exactly `times` times. */
  async mutateFunction(signature: string, from: string, to: string, times = 1): Promise<void> {
    const source = await this.one<string>("SELECT pg_get_functiondef($1::regprocedure)", [signature]);
    const found = source.split(from).length - 1;
    if (found !== times) throw new Error(`mutation of ${signature}: found ${found} of "${from}", wanted ${times}`);
    await this.sql(source.split(from).join(to));
  }
}

async function connect(database: string): Promise<Client> {
  const client = new Client({ connectionString: databaseUrl(database), types });
  client.on("error", () => {}); // a forced drop ends idle connections
  await client.connect();
  return client;
}

async function maintenance(text: string): Promise<void> {
  const client = await connect("postgres");
  try {
    await client.query(text);
  } finally {
    await client.end();
  }
}

async function request(client: Client, role: string, claims: object, text: string | string[], params: unknown[]) {
  await client.query("BEGIN");
  try {
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await client.query(`SET LOCAL ROLE ${role}`);
    let result!: QueryResult<Row>;
    for (const t of [text].flat()) result = await client.query<Row>(t, params);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
}

/** The database's code for a refusal, and the hint the app reads beside it. */
export async function refusal(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (e) {
    const { code, hint } = e as { code?: string; hint?: string };
    if (!code) throw e;
    return hint && /^[a-z_]+$/.test(hint) ? `${code} ${hint}` : code;
  }
  return "accepted";
}

/** An UPDATE or DELETE on a row you can't touch is not an error: it changes nothing. */
export async function changed(work: Promise<QueryResult<Row>>): Promise<number> {
  return (await work).rowCount ?? 0;
}

type Mutation = (db: GuardDb) => Promise<unknown>;
export interface Mutant {
  /** What is broken. */
  name: string;
  mutate: Mutation;
  /** Part of the message of the assertion that must fail, so a mutant can't pass by failing elsewhere. */
  fails: string;
}

/**
 * One rule: the arms on a good schema, and the same arms on a copy broken by each mutant, which must fail at
 * the assertion the mutant names. The mutants run every time, so the day a test can no longer fail, it says so.
 */
export function rule(name: string, arms: (db: GuardDb) => Promise<void>, mutants: Mutant[]): void {
  // Dropped as each test ends, not when the file does: files run side by side, and Postgres has 97 connections.
  const onItsOwn = async (work: (db: GuardDb) => Promise<void>) => {
    const db = await GuardDb.create();
    try {
      await work(db);
    } finally {
      await db.drop();
    }
  };
  it(name, () => onItsOwn(arms));
  for (const m of mutants) {
    it(`${name.split(":")[0]}: goes red when broken: ${m.name}`, () =>
      onItsOwn(async (db) => {
        await m.mutate(db);
        let failure = "every assertion passed";
        try {
          await arms(db);
        } catch (e) {
          failure = (e as Error).message;
        }
        expect(failure, "the broken schema must fail this assertion").toContain(m.fails);
      }));
  }
}

export const breakFunction =
  (signature: string, from: string, to: string, times = 1): Mutation =>
  (db) =>
    db.mutateFunction(signature, from, to, times);
export const run =
  (...statements: string[]): Mutation =>
  async (db) => {
    for (const s of statements) await db.sql(s);
  };
/** Make a trigger function do nothing. */
export const noop = (signature: string, returns = "RETURN NEW"): Mutation => async (db) => {
  const [schema, name] = signature.replace("()", "").split(".");
  await db.sql(`CREATE OR REPLACE FUNCTION ${schema}.${name}() RETURNS trigger LANGUAGE plpgsql AS $m$ BEGIN ${returns}; END $m$`);
};
