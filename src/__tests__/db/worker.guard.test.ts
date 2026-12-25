import { describe, expect } from "vitest";
import { breakFunction, refusal, rule, type GuardDb } from "./guardDb";

/** Section 16, row 93: when the database calls the worker (P1-21, migration 006). */

const HEADERS = { "Content-Type": "application/json", Authorization: "Bearer s3cret" };
/** Stand-ins for pg_net and the Vault, which a test's copy of the database doesn't have. */
async function platform(db: GuardDb) {
  await db.sql("CREATE SCHEMA IF NOT EXISTS vault");
  await db.sql("CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text)");
  await db.sql("CREATE SCHEMA IF NOT EXISTS net");
  await db.sql("CREATE TABLE net.calls (id bigserial, url text, headers jsonb)");
  await db.sql("CREATE FUNCTION net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) RETURNS bigint LANGUAGE sql AS 'INSERT INTO net.calls (url, headers) VALUES ($1, $3) RETURNING id'");
}

describe("the worker's schedule", () => {
  rule(
    "93: it calls only when something is due",
    async (db) => {
      await platform(db);
      const look = async () => {
        await db.sql("DELETE FROM net.calls");
        await db.sql("SELECT private.call_worker()");
        return db.sql("SELECT url, headers FROM net.calls");
      };
      const queue = (key: string, when: string) => db.sql(`SELECT private.enqueue('crew_purge', '{}', $1, now() + interval '${when}')`, [key]);
      await queue("a", "-1 second");
      expect(await look(), "with nowhere to call, it doesn't").toEqual([]);
      await db.sql("INSERT INTO vault.decrypted_secrets VALUES ('worker_url', 'https://app.test/api/worker'), ('worker_secret', 's3cret')");
      expect(await look(), "something due: one call, with the secret").toEqual([{ url: "https://app.test/api/worker", headers: HEADERS }]);
      await db.sql("INSERT INTO vault.decrypted_secrets VALUES ('worker_bypass', 'past')");
      expect((await look())[0]?.headers, "and past Vercel's sign-in").toEqual({ ...HEADERS, "x-vercel-protection-bypass": "past" });

      await db.service("SELECT claim_events(10)");
      expect(await look(), "being worked on: none").toEqual([]);
      await queue("a", "-1 second");
      expect(await look(), "waiting on the one being worked on: none").toEqual([]);
      await db.sql("UPDATE events SET claimed_at = now() - interval '6 minutes' WHERE status = 'claimed'");
      expect((await look()).length, "a claim left behind: a call").toBe(1);
      await db.sql("DELETE FROM events");
      await queue("b", "1 day");
      expect(await look(), "nothing due yet: none").toEqual([]);

      const eve = await db.login("Eve");
      expect(await refusal(db.as(eve, "SELECT private.call_worker()")), "no login makes it call").toBe("42501");

      await db.sql("INSERT INTO events (kind, status, claimed_at) SELECT 'crew_purge', s, now() - d FROM unnest(ARRAY['done', 'dead']) s, unnest(ARRAY[interval '1 day', interval '8 days']) d");
      await db.sql("SELECT private.prune_events()");
      expect(await db.sql("SELECT status, count(*) AS n FROM events GROUP BY status ORDER BY status"), "what is done goes after a week; what was given up on stays").toEqual([
        { status: "dead", n: 2 }, { status: "done", n: 1 }, { status: "queued", n: 1 },
      ]);
    },
    [
      { name: "it always calls", mutate: breakFunction("private.call_worker()", "IF NOT EXISTS (\n    SELECT 1 FROM public.events e", "IF false AND NOT EXISTS (\n    SELECT 1 FROM public.events e"), fails: "being worked on: none" },
      { name: "a waiting one counts as due", mutate: breakFunction("private.call_worker()", "AND c.dedupe_key = e.dedupe_key", "AND false"), fails: "waiting on the one being worked on" },
      { name: "a claim left behind is forgotten", mutate: breakFunction("private.call_worker()", "e.claimed_at < now() - interval '5 minutes'", "false"), fails: "a claim left behind" },
      { name: "everything old is pruned", mutate: breakFunction("private.prune_events()", "status = 'done' AND ", ""), fails: "what was given up on stays" },
    ],
  );
});
