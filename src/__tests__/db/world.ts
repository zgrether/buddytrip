import { randomUUID } from "node:crypto";
import type { GuardDb, Login } from "./guardDb";

/**
 * One crew with one of everything the access rules talk about. Made through the app's own functions where a
 * login would call one.
 *
 *   ann  the crew's admin; on the trip and in the competition
 *   bob  organizes the trip, its competition and the crew's competition; not an admin
 *   cat  a player: on the trip, in the competition, in every game
 *   dan  a member of the crew who is in none of it
 *   fay  an admin of the crew who is in none of it
 *   gus  a member, on the trip as a draft (not invited yet)
 *   eve  an outsider, with a crew of her own
 *   ivy  an invited person: an email, no login
 */
export interface World {
  ann: Login; bob: Login; cat: Login; dan: Login; eve: Login; fay: Login; gus: Login;
  /** Their person rows in the crew. */
  p: Record<"ann" | "bob" | "cat" | "dan" | "fay" | "gus" | "ivy", string>;
  crew: string;
  trip: string; tripComp: string; tripStage: string;
  /** On the trip, in its competition; on the trip, Just for fun. */
  tripCompGame: string; tripGame: string;
  comp: string; stage: string; red: string; blue: string;
  /** In the crew's competition: bob for blue against cat for red. */
  compGame: string;
  /** A crew game, organized by cat, who runs nothing else. Players: bob, cat, dan. */
  crewGame: string;
  /** Cat's own game, in no crew. */
  ownGame: string;
  /** Seats, by game id and then by person. */
  seat: Record<string, Record<string, string>>;
}

export const id = () => randomUUID();

/** A login that is a member of the crew. */
export async function member(db: GuardDb, crew: string, name: string, role = "member"): Promise<[Login, string]> {
  const login = await db.login(name);
  const person = await db.one<string>(
    "INSERT INTO people (crew_id, account_id, name, state, role) VALUES ($1, $2, $3, 'member', $4) RETURNING id",
    [crew, login.id, name, role],
  );
  return [login, person];
}

/** Insert a game as a login does: with its own id, and nothing returned. */
export async function newGame(db: GuardDb, by: Login, cols: Record<string, unknown>): Promise<string> {
  const row: Record<string, unknown> = { id: id(), game_type_id: "gtt_stroke_play", name: "Game", ...cols };
  const keys = Object.keys(row);
  await db.as(by, `INSERT INTO games (${keys}) VALUES (${keys.map((_, i) => `$${i + 1}`)})`, Object.values(row));
  return row.id as string;
}

export async function seat(db: GuardDb, game: string, cols: Record<string, unknown>): Promise<string> {
  const keys = ["game_id", ...Object.keys(cols)];
  return db.one<string>(
    `INSERT INTO game_players (${keys}) VALUES (${keys.map((_, i) => `$${i + 1}`)}) RETURNING id`,
    [game, ...Object.values(cols)],
  );
}

/** Scoring open: what "Start" does. */
export const goLive = (db: GuardDb, game: string) =>
  db.sql("UPDATE games SET status = 'active', scoring_enabled = true WHERE id = $1", [game]);

export const SCORE = "INSERT INTO score_entries (game_id, player_id, unit_label, value) VALUES ($1, $2, $3, $4)";

/** Standings as the worker writes them: queue a compute for the stage, claim it, write, finish. */
export async function writeStandings(db: GuardDb, stage: string, rows: Record<string, unknown>[]): Promise<void> {
  await db.sql("SELECT private.enqueue('standings_compute', jsonb_build_object('stageId', $1::text), $1::text)", [stage]);
  const { rows: claimed } = await db.service("SELECT id, attempts, dedupe_key FROM claim_events(200)");
  const mine = claimed.find((e) => e.dedupe_key === stage);
  if (!mine) throw new Error("the stage's compute was not claimed");
  const wrote = (await db.service("SELECT write_standings($1, $2, $3) AS ok", [mine.id, mine.attempts, JSON.stringify(rows)])).rows[0].ok;
  if (!wrote) throw new Error("the standings were not written");
  await db.service("SELECT finish_event($1, $2)", [mine.id, mine.attempts]);
}

export async function world(db: GuardDb): Promise<World> {
  const ann = await db.login("Ann");
  const crew = await db.oneAs<string>(ann, "SELECT create_crew('The Crew')");
  const annP = await db.one<string>("SELECT id FROM people WHERE crew_id = $1", [crew]);
  const [bob, bobP] = await member(db, crew, "Bob");
  const [cat, catP] = await member(db, crew, "Cat");
  const [dan, danP] = await member(db, crew, "Dan");
  const [fay, fayP] = await member(db, crew, "Fay", "admin");
  const [gus, gusP] = await member(db, crew, "Gus");
  const ivyP = await db.oneAs<string>(ann, "SELECT add_person($1, 'Ivy', 'ivy@guard.test')", [crew]);
  const eve = await db.login("Eve");
  await db.as(eve, "SELECT create_crew('Elsewhere')");

  const trip = await db.oneAs<string>(bob, "SELECT create_trip($1, 'The Trip')", [crew]);
  await db.sql(
    "INSERT INTO trip_people (trip_id, person_id, crew_id, invited_at) VALUES ($1,$2,$5,now()), ($1,$3,$5,now()), ($1,$4,$5,NULL)",
    [trip, annP, catP, gusP, crew],
  );
  const tripComp = await db.oneAs<string>(bob, "SELECT create_competition($1, 'Trip Cup', 'cup', 'head_to_head', $2)", [crew, trip]);
  const comp = await db.oneAs<string>(bob, "SELECT create_competition($1, 'Crew Cup', 'cup', 'head_to_head')", [crew]);
  await db.sql("INSERT INTO competition_people (competition_id, person_id, crew_id) VALUES ($1,$2,$4), ($1,$3,$4)", [comp, annP, catP, crew]);
  await db.sql("UPDATE competitions SET opened_at = now()");
  const stageOf = (c: string) => db.one<string>("SELECT id FROM competition_stages WHERE competition_id = $1", [c]);
  const tripStage = await stageOf(tripComp);
  const stage = await stageOf(comp);
  const team = (name: string, color: string) =>
    db.one<string>("INSERT INTO teams (competition_id, name, short_name, color) VALUES ($1, $2, $3, $4) RETURNING id", [comp, name, name.slice(0, 3), color]);
  const red = await team("Reds", "red");
  const blue = await team("Blues", "blue");
  await db.sql("INSERT INTO team_members (competition_id, person_id, team_id) VALUES ($1,$2,$3), ($1,$4,$5)", [comp, catP, red, bobP, blue]);

  const tripCompGame = await newGame(db, bob, { crew_id: crew, trip_id: trip, competition_id: tripComp, stage_id: tripStage });
  const tripGame = await newGame(db, bob, { crew_id: crew, trip_id: trip });
  const compGame = await newGame(db, bob, { crew_id: crew, competition_id: comp, stage_id: stage });
  const crewGame = await newGame(db, cat, { crew_id: crew });
  const ownGame = await newGame(db, cat, { owner_account_id: cat.id });

  const seats: World["seat"] = {};
  for (const g of [tripCompGame, tripGame, compGame, crewGame]) {
    seats[g] = { bob: await seat(db, g, { person_id: bobP }), cat: await seat(db, g, { person_id: catP }) };
  }
  seats[crewGame].dan = await seat(db, crewGame, { person_id: danP });
  seats[ownGame] = { cat: await seat(db, ownGame, { name: "Cat", account_id: cat.id }) };

  return {
    ann, bob, cat, dan, eve, fay, gus,
    p: { ann: annP, bob: bobP, cat: catP, dan: danP, fay: fayP, gus: gusP, ivy: ivyP },
    crew, trip, tripComp, tripStage, tripCompGame, tripGame, comp, stage, red, blue, compGame, crewGame, ownGame,
    seat: seats,
  };
}
