import { describe, expect } from "vitest";
import { refusal, rule, run, type GuardDb } from "./guardDb";
import { id, newGame, world } from "./world";

/** P1-27: ids are not buried in JSON. Every JSON column says here what it holds. */

/** Settings: the database refuses an id in these (migration 009). The value is the constraint that does. */
const NO_IDS: Record<string, string> = {
  "competition_stages.config": "competition_stages_config_no_ids",
  "games.bracket_config": "games_bracket_config_no_ids",
  "games.config": "games_config_no_ids",
  "games.modifiers": "games_modifiers_no_ids",
};

/** The other JSON columns, and why each is not checked. One that holds ids says so: a move must re-map them. */
const UNCHECKED: Record<string, string> = {
  "account_settings.notification_prefs": "switches by notification type",
  "competition_standings.detail": "not written yet (P5-04); computed again from results, never moved",
  "correction_copies.holes": "HOLDS IDS: a finished game's rows, whole, while it is being corrected; a day at most outside a competition. Close them before a move",
  "correction_copies.scores": "HOLDS IDS: as holes",
  "correction_copies.skins": "HOLDS IDS: as holes",
  "courses.handicap_index": "numbers",
  "courses.par": "numbers",
  "courses.tee_sets": "tee names and yards",
  "events.payload": "HOLDS IDS: queued work names what it is about, and is gone once done",
  "game_recredits.after": "HOLDS IDS: teamId per row (src/lib/recredit.ts)",
  "game_recredits.before": "HOLDS IDS: teamId per row (src/lib/recredit.ts)",
  "games.points_distribution": "numbers",
  "games.scorecard_schema": "the card: units, pars and the tee's name, ratings and yards",
  "score_entries.annotations": "display notes on a score",
};

const GOOD = '{"stableford":{"floor":-1},"holes":[3,7],"seeding":"random"}';

async function arms(db: GuardDb) {
  const w = await world(db);
  const game = await newGame(db, w.cat, { crew_id: w.crew });
  const person = id();
  const bad = [
    ["as a value", JSON.stringify({ a: [{ who: person }] })],
    ["as a key", JSON.stringify({ [person.toUpperCase()]: 1 })],
    ["a placeholder", JSON.stringify({ a: "ghost-abc" })],
  ];
  for (const col of ["config", "modifiers", "bracket_config"]) {
    const write = `UPDATE games SET ${col} = $1 WHERE id = $2`;
    expect(await refusal(db.as(w.cat, write, [GOOD, game])), `games.${col} takes settings`).toBe("accepted");
    for (const [how, value] of bad) expect(await refusal(db.as(w.cat, write, [value, game])), `games.${col} refuses an id ${how}`).toBe("23514");
  }
  const write = "UPDATE competition_stages SET config = $1 WHERE id = $2";
  expect(await refusal(db.as(w.bob, write, [GOOD, w.stage])), "a stage's config takes settings").toBe("accepted");
  for (const [how, value] of bad) expect(await refusal(db.as(w.bob, write, [value, w.stage])), `a stage's config refuses an id ${how}`).toBe("23514");
}

describe("ids in JSON", () => {
  rule(
    "P1-27: a settings field holds no id",
    arms,
    Object.entries(NO_IDS).map(([col, constraint]) => ({
      name: `${col} is not checked`,
      mutate: run(`ALTER TABLE ${col.split(".")[0]} DROP CONSTRAINT ${constraint}`),
      fails: col === "competition_stages.config" ? "a stage's config refuses" : `${col} refuses`,
    })),
  );

  const catalogue = async (db: GuardDb) => {
    const found = await db.sql<{ col: string }>(`
      SELECT c.relname || '.' || a.attname AS col FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
       WHERE c.relnamespace IN ('public'::regnamespace, 'private'::regnamespace) AND c.relkind IN ('r', 'p')
         AND a.atttypid IN ('json'::regtype, 'jsonb'::regtype, 'json[]'::regtype, 'jsonb[]'::regtype)`);
    expect(found.map((r) => r.col).sort(), "every JSON column is classified").toEqual([...Object.keys(NO_IDS), ...Object.keys(UNCHECKED)].sort());
  };
  rule("P1-27: a new JSON column is classified", catalogue, [
    { name: "a column nobody listed", mutate: run("ALTER TABLE crews ADD COLUMN extra jsonb"), fails: "every JSON column is classified" },
  ]);
});
