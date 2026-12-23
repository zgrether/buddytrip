import { describe, expect } from "vitest";
import { breakFunction, changed, noop, refusal, rule, run } from "./guardDb";
import { goLive, id, member, newGame, SCORE, world } from "./world";

/** Section 16, rows 1 to 22 that are about being in things. The row number starts each name. */

const RENAME_GAME = "UPDATE games SET name = 'Renamed' WHERE id = $1";
const RENAME_TRIP = "UPDATE trips SET name = 'Renamed' WHERE id = $1";
const RENAME_COMP = "UPDATE competitions SET name = 'Renamed' WHERE id = $1";

describe("being in a crew, a trip, a competition", () => {
  rule(
    "1: only a current member is anyone",
    async (db) => {
      const w = await world(db);
      const link = await db.oneAs<string>(w.ann, "INSERT INTO invites (crew_id, kind) VALUES ($1, 'crew_link') RETURNING token", [w.crew]);
      await db.as(w.eve, "SELECT request_to_join($1)", [link]);
      const people = "SELECT name FROM people WHERE crew_id = $1 ORDER BY name";
      expect((await db.rowsAs(w.dan, people, [w.crew])).length, "a member reads the crew's people").toBe(8);
      expect(await db.rowsAs(w.eve, people, [w.crew]), "someone waiting for approval reads only herself").toEqual([{ name: "Eve" }]);
      expect(await db.rowsAs(w.eve, "SELECT id FROM crews WHERE id = $1", [w.crew]), "and not the crew").toEqual([]);
    },
    [{ name: "any state counts as a member", mutate: breakFunction("private.my_people()", " AND p.state = 'member'", ""), fails: "reads only herself" }],
  );

  rule(
    "2: a job needs a current member",
    async (db) => {
      const w = await world(db);
      expect(await changed(db.as(w.cat, RENAME_GAME, [w.crewGame])), "the organizer edits the game").toBe(1);
      // By the service role, leaving the login on the row and the job row in place: remove_person clears both.
      await db.service("UPDATE people SET state = 'suggested' WHERE id = $1", [w.p.cat]);
      expect(await db.one("SELECT count(*) FROM game_organizers WHERE game_id = $1 AND person_id = $2", [w.crewGame, w.p.cat])).toBe(1);
      expect(await changed(db.as(w.cat, RENAME_GAME, [w.crewGame])), "no longer a member: refused").toBe(0);
    },
    [{ name: "any state counts as a member", mutate: breakFunction("private.my_people()", " AND p.state = 'member'", ""), fails: "no longer a member" }],
  );

  rule(
    "2b: leaving takes the login off",
    async (db) => {
      const w = await world(db);
      const mine = "SELECT id FROM games WHERE crew_id = $1";
      expect((await db.rowsAs(w.cat, mine, [w.crew])).length, "before: she reads the crew's games").toBeGreaterThan(0);
      await db.as(w.ann, "SELECT remove_person($1)", [w.p.cat]);
      expect(await db.one("SELECT account_id FROM people WHERE id = $1", [w.p.cat]), "the login is off the row").toBeNull();
      expect(await db.rowsAs(w.cat, mine, [w.crew]), "after: nothing").toEqual([]);
    },
    [
      {
        name: "the login stays on the row",
        mutate: async (db) => {
          await db.sql("ALTER TABLE people DROP CONSTRAINT people_invited_no_account");
          await db.mutateFunction("public.remove_person(uuid)", "SET account_id = NULL, state", "SET state");
        },
        fails: "the login is off the row",
      },
    ],
  );

  rule(
    "3: a game's organizer who comes off the trip",
    async (db) => {
      const w = await world(db);
      await db.sql("INSERT INTO game_organizers (game_id, person_id) VALUES ($1, $2)", [w.tripGame, w.p.cat]);
      expect(await changed(db.as(w.cat, RENAME_GAME, [w.tripGame])), "on the trip: manages the game").toBe(1);
      await db.sql("DELETE FROM trip_people WHERE trip_id = $1 AND person_id = $2", [w.trip, w.p.cat]);
      expect(await db.one("SELECT count(*) FROM game_organizers WHERE game_id = $1 AND person_id = $2", [w.tripGame, w.p.cat])).toBe(1);
      // Asked of the function: an UPDATE she can't see the row for changes nothing whatever this answers.
      expect(await db.oneAs(w.cat, "SELECT private.can_manage_game($1)", [w.tripGame]), "off the trip: refused").toBe(false);
    },
    [
      {
        name: "the organizer's row is enough",
        mutate: breakFunction(
          "private.can_manage_game_row(uuid,uuid,uuid,uuid,uuid)",
          "\n     AND private.can_see_game_row(p_crew_id, p_trip_id, p_competition_id, p_owner);",
          ";",
        ),
        fails: "off the trip: refused",
      },
    ],
  );

  rule(
    "4: a trip's organizer who comes off the trip",
    async (db) => {
      const w = await world(db);
      expect(await changed(db.as(w.bob, RENAME_TRIP, [w.trip])), "the organizer edits the trip").toBe(1);
      await db.sql("DELETE FROM trip_people WHERE trip_id = $1 AND person_id = $2", [w.trip, w.p.bob]);
      expect(await db.one("SELECT count(*) FROM trip_organizers WHERE trip_id = $1", [w.trip]), "the job goes with the place").toBe(0);
      expect(await changed(db.as(w.bob, RENAME_TRIP, [w.trip])), "and so does the say").toBe(0);
    },
    [
      {
        name: "the organizer row is keyed to the trip and the person",
        mutate: run(
          "ALTER TABLE trip_organizers DROP CONSTRAINT trip_organizers_trip_id_person_id_fkey",
          "ALTER TABLE trip_organizers ADD FOREIGN KEY (trip_id) REFERENCES trips, ADD FOREIGN KEY (person_id) REFERENCES people",
        ),
        fails: "the job goes with the place",
      },
    ],
  );

  rule(
    "5: a competition's organizer or captain who is out of it",
    async (db) => {
      const w = await world(db);
      await db.sql("UPDATE team_members SET is_captain = true WHERE person_id = $1", [w.p.cat]);
      const captain = () => db.oneAs(w.cat, "SELECT private.is_team_captain($1)", [w.red]);
      const manages = () => db.oneAs(w.bob, "SELECT private.can_manage_competition($1)", [w.comp]);
      expect([await manages(), await captain()], "in Who's in: both hold").toEqual([true, true]);
      await db.sql("DELETE FROM competition_people WHERE competition_id = $1 AND person_id IN ($2, $3)", [w.comp, w.p.bob, w.p.cat]);
      expect(await db.one("SELECT count(*) FROM competition_organizers WHERE competition_id = $1", [w.comp])).toBe(1);
      expect(await db.one("SELECT count(*) FROM team_members WHERE is_captain")).toBe(1);
      expect(await manages(), "out of it: the organizer is refused").toBe(false);
      expect(await captain(), "out of it: the captain is refused").toBe(false);
    },
    [
      {
        name: "an organizer needn't be in it",
        mutate: breakFunction("private.can_manage_competition(uuid)", "private.in_competition_pool(p_competition_id, c.trip_id, me.person_id)", "true"),
        fails: "the organizer is refused",
      },
      {
        name: "a captain needn't be in it",
        mutate: breakFunction("private.is_team_captain(uuid)", "private.in_competition_pool(c.id, c.trip_id, me.person_id)", "true"),
        fails: "the captain is refused",
      },
    ],
  );

  rule(
    "6: a trip is its people's",
    async (db) => {
      const w = await world(db);
      await goLive(db, w.tripGame);
      await db.as(w.bob, SCORE, [w.tripGame, w.seat[w.tripGame].bob, "1", 4]);
      const seen = async (l: typeof w.cat) => [
        (await db.rowsAs(l, "SELECT id FROM trips WHERE id = $1", [w.trip])).length,
        (await db.rowsAs(l, "SELECT id FROM games WHERE id = $1", [w.tripGame])).length,
        (await db.rowsAs(l, "SELECT id FROM score_entries WHERE game_id = $1", [w.tripGame])).length,
      ];
      expect(await seen(w.cat), "on the trip: the trip, its game, its score").toEqual([1, 1, 1]);
      expect(await seen(w.dan), "in the crew but not on the trip: none of them").toEqual([0, 0, 0]);
    },
    [
      {
        name: "the crew arm takes trip games too",
        mutate: breakFunction("private.visible_game_ids()", "WHERE g.trip_id IS NULL AND g.competition_id IS NULL", "WHERE g.competition_id IS NULL"),
        fails: "none of them",
      },
    ],
  );

  rule(
    "7: a draft on a trip waits",
    async (db) => {
      const w = await world(db);
      const sees = () => db.rowsAs(w.gus, "SELECT id FROM trips WHERE id = $1", [w.trip]);
      expect(await sees(), "a draft doesn't see the trip").toEqual([]);
      await db.as(w.bob, "UPDATE trip_people SET invited_at = now() WHERE person_id = $1", [w.p.gus]);
      expect((await sees()).length, "invited, he does").toBe(1);
    },
    [{ name: "drafts count", mutate: breakFunction("private.my_trip_ids()", " AND tp.invited_at IS NOT NULL", ""), fails: "a draft doesn't see" }],
  );

  rule(
    "8: a competition is its people's",
    async (db) => {
      const w = await world(db);
      const tile = "SELECT id FROM competitions WHERE id = $1";
      expect((await db.rowsAs(w.cat, tile, [w.comp])).length, "in Who's in: the tile").toBe(1);
      expect(await db.rowsAs(w.dan, tile, [w.comp]), "in the crew only: nothing").toEqual([]);
    },
    [
      {
        name: "the crew sees every competition",
        mutate: breakFunction(
          "private.my_competition_ids()",
          "SELECT c.id FROM public.competitions c WHERE c.trip_id IN (SELECT private.my_trip_ids());",
          "SELECT c.id FROM public.competitions c WHERE c.trip_id IN (SELECT private.my_trip_ids()) OR c.crew_id IN (SELECT private.my_crew_ids());",
        ),
        fails: "in the crew only",
      },
    ],
  );

  rule(
    "9: a competition still in planning",
    async (db) => {
      const w = await world(db);
      await goLive(db, w.compGame);
      await db.as(w.bob, SCORE, [w.compGame, w.seat[w.compGame].bob, "1", 4]);
      const inside = async (l: typeof w.cat) => {
        const counts: Record<string, number> = {};
        for (const [t, col, v] of [
          ["competitions", "id", w.comp],
          ["competition_stages", "competition_id", w.comp],
          ["teams", "competition_id", w.comp],
          ["games", "competition_id", w.comp],
          ["score_entries", "game_id", w.compGame],
        ])
          counts[t] = (await db.rowsAs(l, `SELECT 1 FROM ${t} WHERE ${col} = $1`, [v])).length;
        const listens = await db.oneAs(l, "SELECT private.can_listen('competition:' || $1::text)", [w.comp]);
        return { ...counts, listens };
      };
      const all = { competitions: 1, competition_stages: 1, teams: 2, games: 1, score_entries: 1, listens: true };
      expect(await inside(w.cat), "opened: its people see inside").toEqual(all);
      await db.as(w.bob, "UPDATE competitions SET opened_at = NULL WHERE id = $1", [w.comp]);
      expect(await inside(w.cat), "in planning: the tile only").toEqual({
        competitions: 1, competition_stages: 0, teams: 0, games: 0, score_entries: 0, listens: false,
      });
      expect(await inside(w.bob), "its organizer sees inside either way").toEqual(all);
    },
    [
      {
        name: "every competition reads as opened",
        mutate: breakFunction("private.my_open_competition_ids()", "c.opened_at IS NOT NULL", "true"),
        fails: "in planning: the tile only",
      },
      {
        name: "and for listening",
        mutate: breakFunction("private.can_open_competition(uuid)", "c.opened_at IS NOT NULL", "true"),
        fails: "in planning: the tile only",
      },
    ],
  );

  rule(
    "11: emails are the admins'",
    async (db) => {
      const w = await world(db);
      const read = "SELECT email FROM person_contacts WHERE crew_id = $1";
      expect(await db.rowsAs(w.ann, read, [w.crew]), "an admin reads it").toEqual([{ email: "ivy@guard.test" }]);
      expect(await db.rowsAs(w.dan, read, [w.crew]), "a member reads none").toEqual([]);
      expect(await refusal(db.as(w.dan, "INSERT INTO person_contacts (person_id, crew_id, email) VALUES ($1, $2, 'x@y.zz')", [w.p.dan, w.crew])), "or adds one").toBe("42501");
    },
    [
      {
        name: "members read them",
        mutate: run("ALTER POLICY person_contacts_select ON person_contacts USING (crew_id IN (SELECT private.my_crew_ids()))"),
        fails: "a member reads none",
      },
    ],
  );

  rule(
    "12: a login is attached only by the Join tap",
    async (db) => {
      const w = await world(db);
      expect(await refusal(db.as(w.ann, "UPDATE people SET account_id = $1 WHERE id = $2", [w.eve.id, w.p.ivy])), "an admin can't write a login").toBe("42501");
      const token = await db.oneAs<string>(w.ann, "INSERT INTO invites (crew_id, kind, person_id) VALUES ($1, 'person', $2) RETURNING token", [w.crew, w.p.ivy]);
      const ivy = await db.login("Ivy");
      expect(ivy.email).toBe("ivy@guard.test");
      expect(await db.one("SELECT account_id FROM people WHERE id = $1", [w.p.ivy]), "signing up links nothing").toBeNull();
      await db.as(ivy, "SELECT accept_invite($1)", [token]);
      expect(await db.sql("SELECT account_id, state FROM people WHERE id = $1", [w.p.ivy]), "joining does").toEqual([{ account_id: ivy.id, state: "member" }]);
    },
    [{ name: "the column is granted", mutate: run("GRANT UPDATE (account_id) ON people TO authenticated"), fails: "an admin can't write a login" }],
  );

  rule(
    "13: an invite works once",
    async (db) => {
      const w = await world(db);
      const token = await db.oneAs<string>(w.ann, "INSERT INTO invites (crew_id, kind, person_id) VALUES ($1, 'person', $2) RETURNING token", [w.crew, w.p.ivy]);
      const ivy = await db.login("Ivy");
      const accept = (l: typeof ivy) => refusal(db.as(l, "SELECT accept_invite($1)", [token]));
      expect(await accept(ivy), "the first use joins").toBe("accepted");
      expect(await accept(w.eve), "another login is refused").toBe("55000 invite_used");
      expect(await accept(ivy), "and so is the same one").toMatch(/^55000/);
    },
    [
      {
        name: "nothing is ever used",
        mutate: breakFunction("public.accept_invite(uuid)", "IF p.account_id IS NOT NULL OR p.left_at IS NOT NULL THEN", "IF false THEN"),
        fails: "another login is refused",
      },
    ],
  );

  rule(
    "18: a game in no crew is its owner's",
    async (db) => {
      const w = await world(db);
      expect(await changed(db.as(w.cat, RENAME_GAME, [w.ownGame])), "the owner edits it").toBe(1);
      expect(await db.rowsAs(w.bob, "SELECT id FROM games WHERE id = $1", [w.ownGame]), "nobody else sees it").toEqual([]);
      expect(await refusal(newGame(db, w.bob, { owner_account_id: w.cat.id })), "nobody makes one for another login").toBe("42501");
    },
    [
      {
        name: "any owner will do",
        mutate: run(
          "ALTER POLICY games_insert ON games WITH CHECK (crew_id IS NULL AND owner_account_id IS NOT NULL OR crew_id IN (SELECT private.my_active_crew_ids()))",
        ),
        fails: "nobody makes one for another login",
      },
    ],
  );

  rule(
    "19: a crew keeps an admin",
    async (db) => {
      const zed = await db.login("Zed");
      const crew = await db.oneAs<string>(zed, "SELECT create_crew('Small')");
      const zedP = await db.one<string>("SELECT id FROM people WHERE crew_id = $1", [crew]);
      const [, other] = await member(db, crew, "Other");
      const demote = "UPDATE people SET role = 'member' WHERE id = $1";
      expect(await refusal(db.as(zed, "SELECT remove_person($1)", [zedP])), "the only admin can't leave").toBe("55000 last_admin");
      expect(await refusal(db.as(zed, demote, [zedP])), "or be demoted").toBe("55000 last_admin");
      await db.as(zed, "UPDATE people SET role = 'admin' WHERE id = $1", [other]);
      expect(await refusal(db.as(zed, "SELECT remove_person($1)", [zedP])), "with another admin, he leaves").toBe("accepted");
    },
    [{ name: "nothing checks", mutate: noop("private.keep_one_admin()", "RETURN NULL"), fails: "the only admin can't leave" }],
  );

  rule(
    "22: deleting a login leaves the person and the scores",
    async (db) => {
      const w = await world(db);
      await goLive(db, w.crewGame);
      await db.as(w.cat, SCORE, [w.crewGame, w.seat[w.crewGame].cat, "1", 4]);
      expect(await db.one("SELECT count(*) FROM home_items WHERE account_id = $1", [w.cat.id])).toBeGreaterThan(0);
      expect(await refusal(db.sql("DELETE FROM auth.users WHERE id = $1", [w.cat.id])), "the login is deleted").toBe("accepted");
      expect(await db.sql("SELECT name, state, account_id FROM people WHERE id = $1", [w.p.cat])).toEqual([{ name: "Cat", state: "former", account_id: null }]);
      expect(await db.one("SELECT value FROM score_entries WHERE player_id = $1", [w.seat[w.crewGame].cat])).toBe(4);
      expect(await db.one("SELECT count(*) FROM home_items WHERE account_id = $1", [w.cat.id])).toBe(0);
    },
    // Without the trigger the delete fails on people_member_has_account: never a member with no login.
    [{ name: "nothing detaches the people", mutate: run("DROP TRIGGER detach_people ON accounts"), fails: "the login is deleted" }],
  );

  rule(
    "49: an admin isn't in everything",
    async (db) => {
      const w = await world(db);
      await goLive(db, w.tripGame);
      await db.as(w.bob, SCORE, [w.tripGame, w.seat[w.tripGame].bob, "1", 4]);
      const count = async (l: typeof w.fay, t: string, col: string, v: string) => (await db.rowsAs(l, `SELECT 1 FROM ${t} WHERE ${col} = $1`, [v])).length;
      const view = async (l: typeof w.fay) => ({
        trip: await count(l, "trips", "id", w.trip),
        tripPeople: await count(l, "trip_people", "trip_id", w.trip),
        tripGame: await count(l, "games", "id", w.tripGame),
        scores: await count(l, "score_entries", "game_id", w.tripGame),
        listens: await db.oneAs(l, "SELECT private.can_listen('game:' || $1::text)", [w.tripGame]),
        managesTrip: await db.oneAs(l, "SELECT private.can_manage_trip($1)", [w.trip]),
        comp: await count(l, "competitions", "id", w.comp),
        teams: await count(l, "teams", "competition_id", w.comp),
        compGame: await count(l, "games", "id", w.compGame),
        managesComp: await db.oneAs(l, "SELECT private.can_manage_competition($1)", [w.comp]),
        seesGame: await db.oneAs(l, "SELECT private.can_see_game($1)", [w.tripGame]),
      });
      expect(await view(w.bob), "the organizer sees and runs it all").toEqual({
        trip: 1, tripPeople: 4, tripGame: 1, scores: 1, listens: true, managesTrip: true, comp: 1, teams: 2, compGame: 1, managesComp: true, seesGame: true,
      });
      expect(await view(w.fay), "an admin who isn't in it: nothing").toEqual({
        trip: 0, tripPeople: 0, tripGame: 0, scores: 0, listens: false, managesTrip: false, comp: 0, teams: 0, compGame: 0, managesComp: false, seesGame: false,
      });
      expect(await changed(db.as(w.fay, RENAME_GAME, [w.tripGame])), "nor changes its game").toBe(0);
      expect(await refusal(newGame(db, w.fay, { crew_id: w.crew, trip_id: w.trip })), "nor adds one to the trip").toBe("42501");
      expect(await refusal(db.as(w.fay, "UPDATE games SET competition_id = $1, stage_id = $2 WHERE id = $3", [w.comp, w.stage, w.crewGame])), "nor moves one into the competition").toBe("42501");
      expect(await refusal(newGame(db, w.bob, { crew_id: w.crew, trip_id: w.trip })), "the organizer adds one").toBe("accepted");
    },
    [
      {
        name: "an admin is on every trip",
        mutate: breakFunction("private.my_trip_ids()", "  UNION\n", "  UNION SELECT t.id FROM public.trips t WHERE t.crew_id IN (SELECT private.my_admin_crew_ids())\n  UNION\n"),
        fails: "an admin who isn't in it",
      },
      {
        name: "an admin is in every competition",
        mutate: breakFunction("private.my_competition_ids()", "  UNION\n", "  UNION SELECT x.id FROM public.competitions x WHERE x.crew_id IN (SELECT private.my_admin_crew_ids())\n  UNION\n"),
        fails: "an admin who isn't in it",
      },
      {
        name: "an admin sees any game, asked one at a time",
        mutate: breakFunction(
          "private.can_see_game_row(uuid,uuid,uuid,uuid)",
          "IF me.person_id IS NULL THEN RETURN false; END IF;",
          "IF me.person_id IS NULL THEN RETURN false; END IF; IF me.is_admin THEN RETURN true; END IF;",
        ),
        fails: "an admin who isn't in it",
      },
      {
        name: "an admin manages any trip",
        mutate: breakFunction("private.can_manage_trip(uuid)", "OR (me.is_admin AND EXISTS", "OR me.is_admin OR (me.is_admin AND EXISTS"),
        fails: "an admin who isn't in it",
      },
      {
        name: "an admin manages any competition",
        mutate: breakFunction("private.can_manage_competition(uuid)", "RETURN private.in_competition_pool", "RETURN me.is_admin OR private.in_competition_pool"),
        fails: "an admin who isn't in it",
      },
    ],
  );

  rule(
    "51: only admins invite, and an admin doesn't invite herself onto a trip",
    async (db) => {
      const w = await world(db);
      const invite = "INSERT INTO invites (crew_id, kind, person_id) VALUES ($1, 'person', $2)";
      expect(await refusal(db.as(w.dan, invite, [w.crew, w.p.ivy])), "a member can't invite").toBe("42501");
      expect(await refusal(db.as(w.ann, invite, [w.crew, w.p.ivy])), "an admin can").toBe("accepted");
      expect(await refusal(db.as(w.dan, "SELECT suggest_person($1, 'Joe', 'joe@guard.test')", [w.crew])), "a member suggests").toBe("accepted");
      expect(await refusal(db.as(w.fay, "INSERT INTO trip_people (trip_id, person_id, crew_id, invited_at) VALUES ($1, $2, $3, now())", [w.trip, w.p.fay, w.crew])), "an admin can't put herself on a trip").toBe("42501");
      expect(await refusal(db.as(w.bob, "INSERT INTO trip_people (trip_id, person_id, crew_id, invited_at) VALUES ($1, $2, $3, now())", [w.trip, w.p.fay, w.crew])), "its organizer can").toBe("accepted");
      expect(await refusal(db.as(w.cat, "INSERT INTO trip_organizers (trip_id, person_id) VALUES ($1, $2)", [w.trip, w.p.cat])), "nobody makes themselves its organizer").toBe("42501");
    },
    [
      {
        name: "an admin manages any trip",
        mutate: breakFunction("private.can_manage_trip(uuid)", "OR (me.is_admin AND EXISTS", "OR me.is_admin OR (me.is_admin AND EXISTS"),
        fails: "can't put herself on a trip",
      },
      { name: "a member invites", mutate: run("ALTER POLICY invites_insert ON invites WITH CHECK (crew_id IN (SELECT private.my_crew_ids()))"), fails: "a member can't invite" },
    ],
  );

  rule(
    "52: anyone on the trip starts a game there",
    async (db) => {
      const w = await world(db);
      const start = (l: typeof w.cat, gid = id()) => refusal(newGame(db, l, { id: gid, crew_id: w.crew, trip_id: w.trip }));
      const mine = id();
      expect(await start(w.cat, mine), "a player on the trip starts one").toBe("accepted");
      expect(await changed(db.as(w.cat, RENAME_GAME, [mine])), "and runs it").toBe(1);
      expect(await start(w.dan), "not on the trip: refused").toBe("42501");
      expect(await start(w.gus), "on it as a draft: refused").toBe("42501");
      expect(await start(w.fay), "an admin who isn't on it: refused").toBe("42501");
      expect((await db.rowsAs(w.dan, "SELECT 1 FROM games WHERE id = $1", [mine])).length + (await db.rowsAs(w.gus, "SELECT 1 FROM games WHERE id = $1", [mine])).length).toBe(0);
    },
    [
      {
        name: "only its organizers start one",
        mutate: run("ALTER POLICY games_insert ON games WITH CHECK (trip_id IS NULL OR private.can_manage_trip(trip_id))"),
        fails: "a player on the trip starts one",
      },
      {
        name: "anyone starts one",
        mutate: run("ALTER POLICY games_insert ON games WITH CHECK (true)"),
        fails: "not on the trip: refused",
      },
    ],
  );

  rule(
    "53: your own name, and only that",
    async (db) => {
      const w = await world(db);
      const rename = "UPDATE people SET name = 'New' WHERE id = $1";
      expect(await changed(db.as(w.dan, rename, [w.p.dan])), "a member renames herself").toBe(1);
      expect(await changed(db.as(w.dan, rename, [w.p.cat])), "not someone else").toBe(0);
      expect(await refusal(db.as(w.dan, "UPDATE people SET role = 'admin' WHERE id = $1", [w.p.dan])), "and doesn't make herself admin").toBe("42501");
      expect(await changed(db.as(w.ann, rename, [w.p.ivy])), "an admin renames an invited person").toBe(1);
      expect(await changed(db.as(w.ann, "UPDATE people SET role = 'admin' WHERE id = $1", [w.p.dan])), "and changes a role").toBe(1);
    },
    [
      { name: "nobody renames herself", mutate: run("ALTER POLICY people_update_self ON people USING (false)"), fails: "a member renames herself" },
      { name: "no check on the role", mutate: noop("private.people_role_guard()"), fails: "doesn't make herself admin" },
    ],
  );
});
