import { createHmac } from "node:crypto";
import type { GuardDb, Login } from "./guardDb";
import type { World } from "./world";

/** What our server does with invites, for the tests of the rules (rows 95 to 99, and 160 to 167). */

const made = (key: string, text: string) => createHmac("sha256", key).update(text).digest("hex");
/** Made up here: the real key is in no file. */
const KEY = "a key for the tests";
export const hashOf = (email: string, key = KEY) => made(key, email.trim().toLowerCase());
export const printOf = (key: string) => made(key, "the key itself");
export const PRINT = printOf(KEY);
export const hashes = (...emails: string[]) => JSON.stringify(Object.fromEntries(emails.map((e) => [e, hashOf(e)])));

export interface Claim { id: number; attempts: number; status: string; payload: { inviteSendId: string } }

/** An admin asks for invites, and our server has read the addresses and made the hashes. */
export async function queue(db: GuardDb, by: Login, crew: string, people: string[], note: string | null = null): Promise<string[]> {
  const emails = await db.sql<{ email: string }>("SELECT email FROM person_contacts WHERE person_id = ANY ($1)", [people]);
  const { rows } = await db.service("SELECT result FROM queue_invites($1, $2, $3, $4, $5, $6)", [by.id, crew, people, note, hashes(...emails.map((e) => e.email)), PRINT]);
  return rows.map((r) => r.result as string);
}
/** The code that was out before 019, and our server with no key: no hashes. */
export const queueWithout = async (db: GuardDb, by: Login, crew: string, people: string[]) =>
  (await db.service("SELECT result FROM queue_invites($1, $2, $3)", [by.id, crew, people])).rows.map((r) => r.result);
/** The world's own events are standings to work out; they are claimed and left. */
export const claim = async (db: GuardDb) => (await db.service("SELECT id, attempts, status, payload FROM claim_events(200) WHERE kind = 'email_send'")).rows as unknown as Claim[];
export const address = async (db: GuardDb, e: Claim) => (await db.service("SELECT invite_send_address($1, $2) AS email", [e.id, e.attempts])).rows[0].email as string | null;
export const words = async (db: GuardDb, e: Claim, hash: string | null, print: string | null = PRINT) =>
  (await db.service("SELECT invite_to_send($1, $2, $3, $4) AS mail", [e.id, e.attempts, hash, print])).rows[0].mail as Record<string, unknown> | null;
/** Both steps: where it goes, and then what it says. */
export async function mail(db: GuardDb, e: Claim) {
  const to = await address(db, e);
  return to === null ? null : words(db, e, hashOf(to));
}
export const end = async (db: GuardDb, e: Claim, outcome: string) =>
  (await db.service("SELECT end_invite_send($1, $2, $3) AS ok", [e.id, e.attempts, outcome])).rows[0].ok;
export const finish = (db: GuardDb, e: Claim, error: string | null = null) => db.service("SELECT finish_event($1, $2, $3)", [e.id, e.attempts, error]);
/** What the worker does with everything that is due. The addresses it went to. */
export async function deliver(db: GuardDb, outcome: "sent" | "refused" | "failed" | "dropped" = "sent"): Promise<string[]> {
  const to: string[] = [];
  for (const e of await claim(db)) {
    const m = await mail(db, e);
    if (m) {
      to.push(m.to as string);
      await end(db, e, outcome);
    }
    await finish(db, e);
  }
  return to;
}

export const add = (db: GuardDb, by: Login, crew: string, name: string, email = `${name.toLowerCase()}@guard.test`) =>
  db.oneAs<string>(by, "SELECT add_person($1, $2, $3)", [crew, name, email]);
export const correct = (db: GuardDb, w: World, person: string, email: string) =>
  db.as(w.ann, "UPDATE person_contacts SET email = $2 WHERE person_id = $1", [person, email]);
export const stop = (db: GuardDb, email: string) => db.service("SELECT stop_invites($1, $2)", [hashOf(email), PRINT]);
/** Hours go by for every email so far. */
export const later = (db: GuardDb, hours: number) => db.sql(`UPDATE private.invite_sends SET ended_at = ended_at - interval '${hours} hours'`);
