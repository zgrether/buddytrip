import { describe, expect } from "vitest";
import { GAME_TYPE_IDS } from "@/lib/gameTypes";
import { GOLF_FORMAT_IDS } from "@/lib/golf";
import { breakFunction, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { id, member, newGame, world, type World } from "./world";

/** Section 16, rows 132 to 137: the Crews tab, a crew's page and New crew (P3-02, P3-13, migration 016). */

const SEATS = "private.counted_seats(uuid[])";
const STATS = "public.crew_stats(uuid)";
const FITS = "private.crew_that_fits(uuid,integer)";
const MAKE = "public.make_crew(uuid,text,text,text,jsonb)";
const CHECK = "public.email_has_account_for_new_crew(uuid,text)";
const MINE = "public.my_crews()";

const SHEET = { game_type_id: "gtt_generic_card", sheet: "blank_sheet" };
/** A player: someone in the crew or a typed name, with their place (none: no score), alone or in a pair. */
interface Played { person?: string; name?: string; place?: number; pair?: string }

/** A finished game, with its results as `finish_game` stores them: one for each player, or one for each pair. */
async function finished(db: GuardDb, cols: Record<string, unknown>, players: Played[]): Promise<string> {
  const row: Record<string, unknown> = { id: id(), game_type_id: "gtt_stroke_play", status: "complete", finished_at: "2026-12-01T12:00:00Z", ...cols };
  const keys = Object.keys(row);
  await db.sql(`INSERT INTO games (${keys}) VALUES (${keys.map((_, i) => `$${i + 1}`)})`, Object.values(row));
  const pairs = new Map<string, string>();
  for (const [i, p] of players.entries()) {
    if (p.pair && !pairs.has(p.pair)) {
      pairs.set(p.pair, await db.one<string>("INSERT INTO play_groups (game_id) VALUES ($1) RETURNING id", [row.id]));
      if (p.place) await db.sql("INSERT INTO game_results (game_id, play_group_id, value_kind, position) VALUES ($1, $2, 'rank', $3)", [row.id, pairs.get(p.pair), p.place]);
    }
    const seat = await db.one<string>("INSERT INTO game_players (game_id, person_id, name, seat, play_group_id) VALUES ($1, $2, $3, $4, $5) RETURNING id", [row.id, p.person ?? null, p.name ?? null, i, p.pair ? pairs.get(p.pair) : null]);
    if (!p.pair && p.place) await db.sql("INSERT INTO game_results (game_id, player_id, value_kind, position) VALUES ($1, $2, 'rank', $3)", [row.id, seat, p.place]);
  }
  return row.id as string;
}

interface Stats { games: number; rounds: number; since: string | null; people: { id: string; name: string; state: string; played: number; won: number; rounds: number }[] }
const stats = (db: GuardDb, l: Login, crew: string) => db.oneAs<Stats>(l, "SELECT crew_stats($1)", [crew]);
/** "Bob 2/1/0": played, won, rounds of golf. */
const lines = (s: Stats) => s.people.map((p) => `${p.name} ${p.played}/${p.won}/${p.rounds}`);

describe("a crew's stats", () => {
  rule(
    "132: Stats counts games played and won, and rounds of golf",
    async (db) => {
      const w = await world(db);
      const [bob, cat, dan] = [w.p.bob, w.p.cat, w.p.dan];
      const only = async (cols: Record<string, unknown>, players: Played[]) => {
        const game = await finished(db, { crew_id: w.crew, ...cols }, players);
        const s = await stats(db, w.ann, w.crew);
        await db.sql("DELETE FROM games WHERE id = $1", [game]);
        return [s.games, s.rounds, ...lines(s)];
      };
      const two = [{ person: bob, place: 1 }, { person: cat, place: 2 }];
      expect(await stats(db, w.ann, w.crew), "a crew that hasn't played").toEqual({ games: 0, rounds: 0, since: null, people: [] });
      expect(await only(SHEET, two), "the first wins").toEqual([1, 0, "Bob 1/1/0", "Cat 1/0/0"]);
      expect(await only(SHEET, [{ person: bob, place: 1 }, { person: cat, place: 1 }, { person: dan, place: 3 }]), "everyone tied for first wins").toEqual([1, 0, "Bob 1/1/0", "Cat 1/1/0", "Dan 1/0/0"]);
      expect(await only(SHEET, [{ person: bob, place: 1, pair: "a" }, { person: dan, place: 1, pair: "a" }, { person: cat, place: 2, pair: "b" }, { name: "Steve", place: 2, pair: "b" }]), "both of a pair win, and a guest isn't listed").toEqual([1, 0, "Bob 1/1/0", "Dan 1/1/0", "Cat 1/0/0"]);
      expect(await only(SHEET, [{ name: "Steve", place: 1 }, { person: cat, place: 2 }]), "a guest's win is nobody's").toEqual([1, 0, "Cat 1/0/0"]);
      expect(await only(SHEET, [...two, { person: dan }]), "no score, not played").toEqual([1, 0, "Bob 1/1/0", "Cat 1/0/0"]);
      expect(await only(SHEET, [{ person: cat, place: 1 }]), "a game played alone").toEqual([0, 0]);
      expect(await only(SHEET, [{ person: cat, place: 1 }, { person: dan }]), "or beside someone with no score").toEqual([0, 0]);
      expect(await only({ ...SHEET, status: "active", finished_at: null }, two), "one that isn't finished").toEqual([0, 0]);

      for (const type of GAME_TYPE_IDS)
        expect(await only({ game_type_id: type }, two), `${type}: golf is a round played and never won, anything else isn't counted`).toEqual(GOLF_FORMAT_IDS.includes(type as never) ? [0, 1, "Bob 0/0/1", "Cat 0/0/1"] : [0, 0]);
      expect(await only({ game_type_id: "gtt_match_play" }, [{ person: bob, place: 1, pair: "a" }, { person: cat, place: 2, pair: "b" }]), "a match too").toEqual([0, 1, "Bob 0/0/1", "Cat 0/0/1"]);
      expect(await only({}, [{ person: cat, place: 1 }]), "a round alone").toEqual([0, 0]);

      await finished(db, { crew_id: w.crew, ...SHEET, finished_at: "2024-03-02T12:00:00Z" }, two);
      await finished(db, { crew_id: w.crew, ...SHEET }, [{ person: dan, place: 1 }, { person: cat, place: 2 }]);
      await finished(db, { crew_id: w.crew, ...SHEET }, [{ person: dan, place: 1 }, { person: cat, place: 2 }]);
      await finished(db, { crew_id: w.crew, finished_at: "2023-06-01T12:00:00Z" }, two);
      const all = await stats(db, w.ann, w.crew);
      expect([all.games, all.rounds, ...lines(all)], "together, the most wins first").toEqual([3, 1, "Dan 2/2/0", "Bob 1/1/1", "Cat 3/0/1"]);
      expect(all.since, "since the first of them").toContain("2023-06-01");
    },
    [
      { name: "a tie has no winner", mutate: breakFunction(SEATS, "= 1, false) AS first", "= 1 AND NOT EXISTS (SELECT 1 FROM public.game_results t WHERE t.game_id = g.id AND t.position = 1 AND t.id <> mine.id), false) AS first"), fails: "everyone tied" },
      { name: "a pair never wins", mutate: breakFunction(SEATS, "COALESCE(mine.position, pair.position)", "mine.position"), fails: "both of a pair" },
      { name: "a guest is listed", mutate: breakFunction(STATS, "FROM each e JOIN public.people p", "FROM each e LEFT JOIN public.people p"), fails: "a guest isn't listed" },
      { name: "no score counts", mutate: breakFunction(SEATS, "(mine.id IS NOT NULL OR pair.id IS NOT NULL)", "true"), fails: "no score, not played" },
      { name: "alone counts", mutate: breakFunction(SEATS, "WHERE s.players > 1", "WHERE true"), fails: "a game played alone" },
      { name: "it isn't over", mutate: breakFunction(SEATS, " AND g.status = 'complete'", ""), fails: "isn't finished" },
      { name: "golf is won", mutate: breakFunction(SEATS, "s.first AND NOT s.golf", "s.first"), fails: "never won" },
      { name: "a format is missing", mutate: breakFunction(SEATS, ", 'gtt_skins'", ""), fails: "gtt_skins" },
      { name: "every type counts", mutate: breakFunction(SEATS, "(g.sheet IS NOT NULL OR g.game_type_id IN ('gtt_stroke_play', 'gtt_match_play', 'gtt_skins'))", "true"), fails: "anything else isn't counted" },
      { name: "since the last", mutate: breakFunction(STATS, "SELECT min(g.finished_at)", "SELECT max(g.finished_at)"), fails: "since the first" },
      { name: "by name", mutate: breakFunction(STATS, "ORDER BY e.won DESC, e.played DESC, p.name", "ORDER BY p.name"), fails: "both of a pair" },
    ],
  );

  rule(
    "133: a crew's stats are its members', and hold only what they can all see",
    async (db) => {
      const w = await world(db);
      const [kim, kimP] = await member(db, w.crew, "Kim");
      const two = [{ person: kimP, place: 1 }, { person: w.p.cat, place: 2 }];
      await finished(db, { crew_id: w.crew, ...SHEET }, two);
      await db.sql("UPDATE games SET status = 'complete', finished_at = now(), sheet = 'blank_sheet' WHERE id = ANY ($1)", [[w.tripGame, w.compGame]]);
      for (const g of [w.tripGame, w.compGame])
        for (const s of Object.values(w.seat[g])) await db.sql("INSERT INTO game_results (game_id, player_id, value_kind, position) VALUES ($1, $2, 'rank', 1)", [g, s]);
      await db.sql("INSERT INTO people (crew_id, account_id, name, state) SELECT id, $1, 'Cat', 'member' FROM crews WHERE name = 'Elsewhere'", [w.cat.id]);

      expect(lines(await stats(db, w.dan, w.crew)), "a member who wasn't in it; a trip's and a competition's games stay out").toEqual(["Kim 1/1/0", "Cat 1/0/0"]);
      expect(lines(await stats(db, w.cat, await db.one("SELECT id FROM crews WHERE name = 'Elsewhere'"))), "another crew's games stay out").toEqual([]);
      expect(await refusal(stats(db, w.eve, w.crew)), "nobody outside").toBe("42501");
      expect(await refusal(db.as(w.ann, "SELECT crew_stats(NULL)")), "no crew").toBe("42501");
      expect(await refusal(db.anon("SELECT crew_stats($1)", [w.crew])), "nobody signed out").toBe("42501");
      expect(await refusal(db.as(w.ann, "SELECT * FROM private.counted_seats(ARRAY[$1::uuid])", [w.crewGame])), "nobody picks the games").toBe("42501");

      await db.as(kim, "SELECT remove_person($1)", [kimP]);
      expect(await refusal(stats(db, kim, w.crew)), "nobody who has left").toBe("42501");
      const { people } = await stats(db, w.dan, w.crew);
      expect(people.map((p) => [p.name, p.state, p.won]), "whose wins stay, by name").toEqual([["Kim", "former", 1], ["Cat", "member", 0]]);
      await db.sql("UPDATE crews SET archived_at = now() WHERE id = $1", [w.crew]);
      expect(await refusal(stats(db, w.dan, w.crew)), "an archived crew can be read").toBe("accepted");
      await db.sql("UPDATE crews SET deleted_at = now() WHERE id = $1", [w.crew]);
      expect(await refusal(stats(db, w.dan, w.crew)), "a deleted one can't").toBe("42501");
    },
    [
      { name: "anyone who can name it", mutate: breakFunction(STATS, "p_crew_id NOT IN (SELECT private.my_crew_ids())", "false"), fails: "nobody outside" },
      { name: "a trip's games show", mutate: breakFunction(STATS, " AND g.trip_id IS NULL", ""), fails: "stay out" },
      { name: "a competition's games show", mutate: breakFunction(STATS, " AND g.competition_id IS NULL", ""), fails: "stay out" },
      { name: "every crew's games", mutate: breakFunction(STATS, "g.crew_id = p_crew_id AND", "g.crew_id IS NOT NULL AND"), fails: "another crew's games" },
      { name: "no crew is a crew", mutate: breakFunction(STATS, "p_crew_id IS NULL OR ", ""), fails: "no crew" },
      { name: "a login picks the games", mutate: run("GRANT EXECUTE ON FUNCTION private.counted_seats(uuid[]) TO authenticated"), fails: "nobody picks" },
      { name: "whoever left is dropped", mutate: breakFunction(STATS, "JOIN public.people p ON p.id = e.person_id", "JOIN public.people p ON p.id = e.person_id AND p.state = 'member'"), fails: "whose wins stay" },
    ],
  );
});

/** A game of someone's with these names typed in, beside them. */
async function typed(db: GuardDb, by: Login, names: string[], playing = true): Promise<string> {
  const game = await newGame(db, by, { owner_account_id: by.id });
  if (playing) await db.sql("INSERT INTO game_players (game_id, name, account_id, seat) VALUES ($1, $2, $3, 0)", [game, by.name, by.id]);
  for (const n of names) await db.sql("INSERT INTO game_players (game_id, name, seat) VALUES ($1, $2, 1)", [game, n]);
  return game;
}

describe("the crew you have", () => {
  rule(
    "134: a crew with everyone in a game but one is offered",
    async (db) => {
      const w = await world(db);
      const found = async (l: Login, game: string) =>
        (await db.rowsAs<{ crew_id: string; n: string }>(l, "SELECT f.crew_id, gp.name AS n FROM crew_but_one($1) f JOIN game_players gp ON gp.id = f.player_id", [game])).map((r) => `${r.crew_id === w.crew ? "The Crew" : "another"}: ${r.n}`).sort();
      const ask = async (names: string[], playing = true) => found(w.cat, await typed(db, w.cat, names, playing));
      expect(await ask([" BOB", "ivy", "Steve"]), "everyone but Steve").toEqual(["The Crew:  BOB", "The Crew: ivy"]);
      expect(await ask(["Bob", "Steve"]), "Bob and me").toEqual(["The Crew: Bob"]);
      expect(await ask(["Steve"]), "a game of two fits every crew I'm in, so none").toEqual([]);
      expect(await ask(["Bob", "Steve"], false), "nor one person of it, when I only kept score").toEqual([]);
      expect(await ask(["Bob", "Ivy", "Steve"], false), "two of it will do").toHaveLength(2);
      expect(await ask(["Bob", "Steve", "Lou"]), "two who aren't in it").toEqual([]);
      expect(await ask(["Bob", "Ivy"]), "everyone is in it: that's the other question").toEqual([]);
      expect(await ask(["Bob", "bob", "Ivy"]), "one person isn't two players").toEqual([]);
      expect(await ask(["Bob", "bob", "Steve"]), "nor two and a guest").toEqual([]);

      const mine = await typed(db, w.cat, ["Bob", "Steve"]);
      expect([await db.rowsAs(w.cat, "SELECT * FROM crew_but_one($1)", [mine]), await db.rowsAs(w.bob, "SELECT * FROM crew_but_one($1)", [mine])].map((r) => r.length), "someone else's game says nothing").toEqual([1, 0]);
      await db.as(w.cat, "UPDATE games SET crew_declined = true WHERE id = $1", [mine]);
      expect(await found(w.cat, mine), "after Not now it isn't asked").toEqual([]);

      const second = await db.oneAs<string>(w.cat, "SELECT create_crew('Second')");
      for (const n of ["Bob", "Steve"]) await db.as(w.cat, "SELECT add_person($1, $2, $3)", [second, n, `${n}.two@guard.test`]);
      expect(await ask(["Bob", "Steve"]), "a crew that has them all comes first").toEqual([]);
      expect(await ask(["Bob", "Lou"]), "two crews that fit: neither").toEqual([]);
      expect(await ask(["Bob", "Ivy", "Lou"]), "one that fits is still the one").toEqual(["The Crew: Bob", "The Crew: Ivy"]);
      expect(await refusal(db.as(w.cat, "SELECT * FROM private.crew_that_fits($1, 2)", [mine])), "nobody asks for two short").toBe("42501");
    },
    [
      { name: "a game of two", mutate: breakFunction(FITS, "IF p_short > 0 AND v_names - p_short + v_playing::integer < 2 THEN RETURN; END IF;", "IF v_names <= p_short AND NOT v_playing THEN RETURN; END IF;"), fails: "nor one person of it" },
      { name: "I count when I'm not playing", mutate: breakFunction(FITS, "v_playing::integer < 2", "1 < 2"), fails: "nor one person of it" },
      { name: "any number short", mutate: breakFunction(FITS, "count(DISTINCT f.person_id) = v_names - p_short", "count(*) < v_names"), fails: "two who aren't in it" },
      { name: "one person fills two seats", mutate: breakFunction(FITS, "count(DISTINCT f.person_id)", "count(*)"), fails: "nor two and a guest" },
      { name: "anyone's game", mutate: breakFunction(FITS, "g.owner_account_id = v_me AND ", ""), fails: "someone else's game" },
      { name: "it asks again", mutate: breakFunction(FITS, " AND NOT g.crew_declined", ""), fails: "after Not now" },
      { name: "it's offered before the one with everyone", mutate: breakFunction(FITS, "p_short = 0 OR NOT EXISTS (", "p_short = 0 OR EXISTS (SELECT 1) OR NOT EXISTS ("), fails: "one person isn't two players" },
      { name: "the first that fits", mutate: breakFunction(FITS, " AND (SELECT count(*) FROM fits) = 1", ""), fails: "two crews that fit" },
      { name: "a login picks how many", mutate: run("GRANT EXECUTE ON FUNCTION private.crew_that_fits(uuid, integer) TO authenticated"), fails: "nobody asks for two short" },
    ],
  );
});

describe("New crew", () => {
  rule(
    "135: a crew and its people are made together, once",
    async (db) => {
      const [zed, pat, eve] = [await db.login("Zed"), await db.login("Pat"), await db.login("Eve")];
      const make = (l: Login, crew: string, people: Record<string, unknown>[] = []) => db.oneAs<string>(l, "SELECT make_crew($1, 'Skins', 'orange', 'home', $2)", [crew, JSON.stringify(people)]);
      const crews = () => db.one<number>("SELECT count(*) FROM crews");
      const pats = { name: "Pat", email: " Pat@guard.test ", role: "admin" };
      expect(await refusal(make(zed, id(), [pats, { name: "Jo", email: "pat@guard.test" }])), "one email, two names").toBe("55000 email_in_crew");
      expect(await refusal(make(zed, id(), [pats, { name: "Jo", email: "jo" }])), "not an email").toBe("55000 email_invalid");
      expect(await crews(), "refused, no crew is left behind").toBe(0);
      expect(await refusal(db.anon("SELECT make_crew($1, 'X', 'orange', 'home')", [id()])), "nobody signed out").toBe("42501");

      const crew = id();
      expect(await make(zed, crew, [pats, { name: "Fran", email: "fran@guard.test", role: "member" }]), "under the phone's id").toBe(crew);
      expect(await db.sql("SELECT name, color, mark FROM crews WHERE id = $1", [crew])).toEqual([{ name: "Skins", color: "orange", mark: "home" }]);
      const people = () => db.sql("SELECT name, state, role, account_id IS NOT NULL AS login FROM people WHERE crew_id = $1 ORDER BY name", [crew]);
      const made = [
        { name: "Fran", state: "pending", role: "member", login: false },
        { name: "Pat", state: "pending", role: "admin", login: false },
        { name: "Zed", state: "member", role: "admin", login: true },
      ];
      expect(await people(), "its maker runs it; everyone else is invited, an account or not").toEqual(made);
      expect(await db.rowsAs(pat, "SELECT id FROM crews WHERE id = $1", [crew]), "they see nothing until they tap Join").toEqual([]);
      expect(await db.one("SELECT count(*) FROM private.invite_sends"), "no email is sent").toBe(0);

      expect(await make(zed, crew, [{ name: "Lou", email: "lou@guard.test" }]), "sent again: the same crew").toBe(crew);
      expect(await people(), "and nothing is added").toEqual(made);
      expect(await refusal(make(eve, crew, [{ name: "Lou", email: "lou@guard.test" }])), "someone else can't take its id").toBe("42501");
      expect(await refusal(make(pat, crew)), "or someone invited").toBe("42501");
      expect(await people()).toEqual(made);

      const twice = `SELECT make_crew('${id()}', 'Twice', 'orange', 'home', '${JSON.stringify([pats])}')`;
      expect(await db.together([zed, twice], [zed, twice]), "two at the same moment").toEqual(["accepted", "accepted"]);
      expect(await crews()).toBe(2);
    },
    [
      { name: "the maker isn't in it", mutate: breakFunction(MAKE, "'member', 'admin' FROM", "'member', 'member' FROM"), fails: "42501" },
      { name: "sent again, it is refused", mutate: breakFunction(MAKE, "IF p_crew_id IN (SELECT private.my_crew_ids()) THEN RETURN p_crew_id; END IF;", ""), fails: "not your crew" },
      { name: "anyone is told it's theirs", mutate: breakFunction(MAKE, "p_crew_id IN (SELECT private.my_crew_ids())", "true"), fails: "can't take its id" },
      { name: "the second adds more", mutate: breakFunction(MAKE, "THEN RETURN p_crew_id; END IF;", "THEN PERFORM private.add_people(p_crew_id, p_people); RETURN p_crew_id; END IF;"), fails: "nothing is added" },
      { name: "nobody is invited", mutate: breakFunction(MAKE, "PERFORM private.add_people(p_crew_id, p_people);", ""), fails: "one email, two names" },
    ],
  );

  rule(
    "136: the email check, for someone making a crew with no game",
    async (db) => {
      const [zed, eve] = [await db.login("Zed"), await db.login("Eve")];
      const ask = (who: string, email: string) => db.service("SELECT email_has_account_for_new_crew($1, $2) AS yes", [who, email]);
      expect([(await ask(zed.id, " Eve@guard.test ")).rows[0].yes, (await ask(zed.id, "nobody@guard.test")).rows[0].yes], "yes or no").toEqual([true, false]);
      expect(await refusal(ask(id(), "eve@guard.test")), "only for someone with an account").toBe("42501");
      expect(await refusal(db.as(zed, "SELECT email_has_account_for_new_crew($1, 'eve@guard.test')", [zed.id])), "never from a login").toBe("42501");
      const crew = await db.oneAs<string>(zed, "SELECT create_crew('Mine')");
      for (let i = 2; i < 60; i++) await ask(zed.id, "x@guard.test");
      expect(await refusal(db.service("SELECT email_has_account($1, $2, 'eve@guard.test')", [zed.id, crew])), "one sixty an hour for every check").toBe("55000 lookup_limit");
      expect(await refusal(ask(zed.id, "eve@guard.test")), "this one too").toBe("55000 lookup_limit");
      expect((await ask(eve.id, "zed@guard.test")).rows[0].yes, "and each has their own").toBe(true);
    },
    [
      { name: "anyone at all", mutate: breakFunction(CHECK, "NOT EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = p_asker)", "p_asker IS NULL"), fails: "only for someone" },
      { name: "it isn't counted", mutate: breakFunction(CHECK, "RETURN private.look_up_account(p_asker, p_email);", "RETURN EXISTS (SELECT 1 FROM auth.users u WHERE u.email = lower(btrim(p_email)));"), fails: "one sixty an hour" },
      { name: "a login asks", mutate: run("GRANT EXECUTE ON FUNCTION email_has_account_for_new_crew(uuid, text) TO authenticated"), fails: "never from a login" },
    ],
  );
});

describe("the Crews tab", () => {
  interface Row { [key: string]: unknown; id: string; name: string; people: number; others: string[]; my_role: string; played_at: string | null; archived_at: string | null; my_person_id: string }
  const mine = (db: GuardDb, l: Login) => db.rowsAs<Row>(l, "SELECT * FROM my_crews()");
  const names = (rows: Row[]) => rows.map((r) => r.name);
  /** Cat's second crew, made a day before The Crew. */
  const older = async (db: GuardDb, w: World) => {
    const crew = await db.oneAs<string>(w.cat, "SELECT create_crew('Older')");
    await db.sql("UPDATE crews SET created_at = now() - interval '1 day' WHERE id = $1", [crew]);
    return crew;
  };

  rule(
    "137: the Crews tab lists my crews, last played first",
    async (db) => {
      const w = await world(db);
      const crew = await older(db, w);
      await db.as(w.dan, "SELECT suggest_person($1, 'Aaron', 'aaron@guard.test')", [w.crew]);
      const [gone] = await member(db, w.crew, "Abe");
      await db.as(gone, "SELECT remove_person((SELECT id FROM people WHERE crew_id = $1 AND account_id = $2))", [w.crew, gone.id]);
      const [first, second] = await mine(db, w.cat);
      expect([first.name, second.name], "not played: the newest first").toEqual(["The Crew", "Older"]);
      expect([first.people, first.others], "everyone in it, the invited too, and three of the others by name").toEqual([7, ["Ann", "Bob", "Dan"]]);
      expect([second.people, second.others], "a crew of one").toEqual([1, []]);
      expect([first.my_role, first.my_person_id, second.my_role], "who I am there").toEqual(["member", w.p.cat, "admin"]);
      expect(names(await mine(db, w.eve)), "nobody else's").toEqual(["Elsewhere"]);
      expect(await mine(db, gone), "or one I've left").toEqual([]);
      expect(await refusal(db.anon("SELECT * FROM my_crews()")), "nobody signed out").toBe("42501");

      await db.sql("UPDATE games SET status = 'complete', finished_at = now() WHERE id = ANY ($1)", [[w.tripGame, w.compGame]]);
      expect((await mine(db, w.dan))[0].played_at, "a trip's or a competition's game isn't told to the crew").toBeNull();
      await finished(db, { crew_id: crew, finished_at: "2020-01-01T12:00:00Z" }, []);
      await finished(db, { crew_id: crew, finished_at: "2099-01-01T12:00:00Z" }, []);
      expect(names(await mine(db, w.cat)), "last played first").toEqual(["Older", "The Crew"]);
      expect((await mine(db, w.cat))[0].played_at, "the last of its games").toContain("2099-01-01");
      await finished(db, { crew_id: w.crew, status: "active", started_at: "2100-01-01T12:00:00Z", finished_at: null }, []);
      expect(names(await mine(db, w.cat)), "one that's on is played now").toEqual(["The Crew", "Older"]);

      await db.sql("UPDATE crews SET archived_at = now() WHERE id = $1", [crew]);
      expect((await mine(db, w.cat)).map((r) => r.archived_at !== null), "an archived one says so").toEqual([false, true]);
      await db.sql("UPDATE crews SET deleted_at = now() WHERE id = $1", [crew]);
      expect(names(await mine(db, w.cat)), "a deleted one is gone").toEqual(["The Crew"]);
    },
    [
      { name: "everyone's crews", mutate: breakFunction(MINE, "FROM private.my_people() m", "FROM (SELECT p.id AS person_id, p.crew_id, p.role = 'admin' AS is_admin FROM public.people p WHERE p.state = 'member') m"), fails: "not played: the newest first" },
      { name: "the suggested count", mutate: breakFunction(MINE, "p.state IN ('member', 'pending')", "p.state <> 'former'", 2), fails: "everyone in it" },
      { name: "whoever left counts", mutate: breakFunction(MINE, "p.state IN ('member', 'pending')", "p.state <> 'suggested'", 2), fails: "everyone in it" },
      { name: "I'm one of the others", mutate: breakFunction(MINE, " AND p.id <> m.person_id", ""), fails: "three of the others" },
      { name: "a trip's game shows", mutate: breakFunction(MINE, " AND g.trip_id IS NULL", ""), fails: "isn't told to the crew" },
      { name: "a competition's game shows", mutate: breakFunction(MINE, " AND g.competition_id IS NULL", ""), fails: "isn't told to the crew" },
      { name: "by the day it was made", mutate: breakFunction(MINE, "COALESCE(last.played_at, c.created_at) DESC", "c.created_at DESC"), fails: "last played first" },
      { name: "a game that's on doesn't count", mutate: breakFunction(MINE, "g.status IN ('active', 'complete')", "g.status = 'complete'"), fails: "one that's on" },
    ],
  );
});
