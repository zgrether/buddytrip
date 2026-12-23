import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GuardDb } from "./guardDb";
import { runFile } from "./guardTemplate";

/** The local test data still loads, and still shows a screen what its header says it does. */
describe("supabase/seed.sql", () => {
  let db: GuardDb;
  beforeAll(async () => {
    db = await GuardDb.create();
    runFile(db.name, "supabase/seed.sql");
  });
  afterAll(() => db.drop());

  it("has every state a person and a game can be in", async () => {
    const values = async (sql: string) => (await db.sql(sql)).map((r) => Object.values(r)[0]);
    expect(await values("SELECT DISTINCT state FROM people ORDER BY 1")).toEqual(["former", "member", "pending", "suggested"]);
    expect(await values("SELECT DISTINCT status FROM games ORDER BY 1")).toEqual(["active", "complete", "pending"]);
  });

  it("shows each login what they are in", async () => {
    const games = async (email: string) => {
      const [{ id }] = await db.sql<{ id: string }>("SELECT id FROM auth.users WHERE email = $1", [email]);
      return (await db.rowsAs({ id, name: "", email }, "SELECT name FROM games ORDER BY name")).map((r) => r.name);
    };
    const trip = ["Euchre", "Last day", "Old Macdonald", "Pacific Dunes", "Sheep Ranch"];
    expect(await games("test-owner@buddytrip.app")).toEqual(["Cornhole", ...trip, "Week 1"]);
    expect(await games("test-member@buddytrip.app")).toEqual(["Cornhole", "Euchre", "Last day", "Muni, after work", "Old Macdonald", "Pacific Dunes", "Sheep Ranch", "Week 1"]);
    expect(await games("dana@buddytrip.app"), "an admin who isn't on the trip").toEqual(["Cornhole"]);
    expect(await games("test-outsider@buddytrip.app")).toEqual([]);
  });
});
