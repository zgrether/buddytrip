import { describe, expect } from "vitest";
import { breakFunction, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { id, member, newGame, world } from "./world";

/** Section 16, rows 121 to 131: keeping a game (P2-07, P2-08, migration 015). */

const SAVE = "public.save_free_sheet(uuid,text,jsonb,jsonb,jsonb,uuid,text)";
const PUT = "public.put_game_in_crew(uuid,uuid,jsonb)";
const MAKE = "public.create_crew_from_game(uuid,text,text,text,jsonb,uuid)";
const GIVE = "private.give_game_crew(uuid,uuid,uuid,jsonb)";
const HOLD = "private.hold_my_loose_game(uuid)";
/** 016 moved these out of `create_crew_from_game` and `crew_for_game`. */
const ADD = "private.add_people(uuid,jsonb)";
const FIND = "private.crew_that_fits(uuid,integer)";

/** Someone who has just signed up, by code: the only name we have is their email's. */
async function newcomer(db: GuardDb, name: string): Promise<Login> {
  const login = { id: id(), name, email: `${name.toLowerCase()}@guard.test` };
  await db.sql(
    "INSERT INTO auth.users (id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) VALUES ($1, 'authenticated', 'authenticated', $2, '{}', '{}', now(), now())",
    [login.id, login.email],
  );
  return login;
}
const account = async (db: GuardDb, l: Login) =>
  (await db.sql<{ name: string; chosen: boolean }>("SELECT display_name AS name, named_at IS NOT NULL AS chosen FROM accounts WHERE id = $1", [l.id]))[0];

/** What a phone holds: Mom and Lou, two rounds. */
function sheet() {
  const [game, mom, lou] = [id(), id(), id()];
  return {
    game, mom, lou,
    players: [{ id: mom, name: "Mom" }, { id: lou, name: " Lou " }] as { id: string; name: string }[],
    scores: [
      { playerId: mom, label: "1", value: 12, enteredAt: "2026-12-28T10:00:00Z" },
      { playerId: lou, label: "1", value: -5, enteredAt: "2026-12-28T10:00:01Z" },
      { playerId: mom, label: "2", value: 0, enteredAt: "2026-12-28T10:05:00Z" },
    ],
  };
}
type Sheet = ReturnType<typeof sheet>;
const saveArgs = (s: Sheet, me: string | null, name: string | null) => [s.game, "blank_sheet", '{"rules":{}}', JSON.stringify(s.players), JSON.stringify(s.scores), me, name];
const save = (db: GuardDb, l: Login, s: Sheet, me: string | null, name: string | null = null) =>
  refusal(db.as(l, "SELECT save_free_sheet($1, $2, $3, $4, $5, $6, $7)", saveArgs(s, me, name)));
const count = (db: GuardDb, table: string, game: string) => db.one<number>(`SELECT count(*) FROM ${table} WHERE game_id = $1`, [game]);

describe("signing up from the free sheet", () => {
  rule(
    "121: a name is a guess until someone chooses it",
    async (db) => {
      const pat = await newcomer(db, "Pat");
      expect(await account(db, pat), "from the email, and not chosen").toEqual({ name: "pat", chosen: false });
      await db.as(pat, "UPDATE accounts SET avatar_mark = 'pizza' WHERE id = $1", [pat.id]);
      expect((await account(db, pat)).chosen, "a face isn't a name").toBe(false);
      expect(await refusal(db.as(pat, "UPDATE accounts SET named_at = now() WHERE id = $1", [pat.id])), "nobody says so without choosing").toBe("42501");
      await db.as(pat, "UPDATE accounts SET display_name = 'pat' WHERE id = $1", [pat.id]);
      expect((await account(db, pat)).chosen, "keeping the guess is choosing it").toBe(true);
    },
    [
      { name: "signing up counts as choosing", mutate: run("ALTER TABLE accounts ALTER COLUMN named_at SET DEFAULT now()"), fails: "and not chosen" },
      { name: "any change counts", mutate: run("DROP TRIGGER named ON accounts", "CREATE TRIGGER named BEFORE UPDATE ON accounts FOR EACH ROW EXECUTE FUNCTION private.account_named()"), fails: "a face isn't a name" },
      { name: "a login writes it", mutate: run("GRANT UPDATE (named_at) ON accounts TO authenticated"), fails: "nobody says so" },
      { name: "choosing isn't noted", mutate: run("DROP TRIGGER named ON accounts"), fails: "keeping the guess" },
    ],
  );

  rule(
    "122: the free sheet is saved once, by whoever sends it first",
    async (db) => {
      const pat = await newcomer(db, "Pat");
      const eve = await db.login("Eve");
      const s = sheet();
      expect(await save(db, pat, s, s.lou), "saved").toBe("accepted");
      expect(await db.sql("SELECT name, seat, account_id FROM game_players WHERE game_id = $1 ORDER BY seat", [s.game]), "its players, in order, and which is me").toEqual([
        { name: "Mom", seat: 0, account_id: null }, { name: "Lou", seat: 1, account_id: pat.id },
      ]);
      expect((await db.rowsAs(pat, "SELECT unit_label AS l, value AS v FROM score_entries WHERE game_id = $1 ORDER BY entered_at", [s.game])).map((r) => `${r.l}:${r.v}`), "its scores").toEqual(["1:12", "1:-5", "2:0"]);
      expect(await db.sql("SELECT status, scoring_enabled AS on, started_at IS NOT NULL AS started, sheet, owner_account_id = $2 AS mine FROM games WHERE id = $1", [s.game, pat.id]), "on, and mine").toEqual([
        { status: "active", on: true, started: true, sheet: "blank_sheet", mine: true },
      ]);
      expect(await db.sql("SELECT state FROM home_items WHERE account_id = $1 AND game_id = $2", [pat.id, s.game]), "and on my Home").toEqual([{ state: "active" }]);
      expect(await refusal(db.as(pat, "INSERT INTO score_entries (game_id, player_id, unit_label, value, entered_at) VALUES ($1, $2, '3', 7, now())", [s.game, s.mom])), "I go on scoring").toBe("accepted");

      expect(await save(db, pat, { ...s, scores: [] }, s.mom), "sent again: done, not refused").toBe("accepted");
      expect([await count(db, "game_players", s.game), await count(db, "score_entries", s.game)], "and nothing changed").toEqual([2, 4]);
      expect(await save(db, eve, s, s.mom), "someone else can't save it as theirs").toBe("42501");
      expect(await db.rowsAs(eve, "SELECT id FROM games WHERE id = $1", [s.game]), "or see it").toEqual([]);
      expect(await refusal(db.anon("SELECT save_free_sheet($1, $2, $3, $4, $5, $6, $7)", saveArgs(sheet(), null, "X"))), "nobody signed out saves one").toBe("42501");

      const twice = sheet();
      const text = `SELECT save_free_sheet('${twice.game}', 'blank_sheet', '{}', '${JSON.stringify(twice.players)}', '${JSON.stringify(twice.scores)}', '${twice.mom}')`;
      expect(await db.together([pat, text], [pat, text]), "two at the same moment").toEqual(["accepted", "accepted"]);
      expect(await count(db, "score_entries", twice.game)).toBe(3);

      // In a crew by the time the lost reply is followed up.
      const crew = await db.oneAs<string>(pat, "SELECT create_crew('Pats')");
      await db.as(pat, "SELECT put_game_in_crew($1, $2)", [s.game, crew]);
      expect(await save(db, pat, s, s.lou), "still done once it has a crew").toBe("accepted");
    },
    [
      { name: "sent again, it is refused", mutate: breakFunction(SAVE, "(g.owner_account_id = v_me OR ", "(false OR "), fails: "sent again" },
      { name: "anyone is told it's done", mutate: breakFunction(SAVE, "WHERE g.id = p_game_id\n                AND (g.owner_account_id = v_me OR g.created_by IN (SELECT private.my_person_ids()))", "WHERE g.id = p_game_id"), fails: "someone else can't" },
      { name: "a crew hides it", mutate: breakFunction(SAVE, " OR g.created_by IN (SELECT private.my_person_ids())", ""), fails: "still done once" },
      { name: "it forgets which is me", mutate: breakFunction(SAVE, "CASE WHEN (p.value ->> 'id')::uuid = p_me THEN v_me END", "NULL::uuid"), fails: "and which is me" },
      { name: "it adds the scores again", mutate: breakFunction(SAVE, "THEN RETURN; END IF;", "THEN DELETE FROM public.score_entries WHERE game_id = p_game_id; RETURN; END IF;"), fails: "nothing changed" },
    ],
  );

  rule(
    "123: a free sheet is small, whole, and not from the future",
    async (db) => {
      const pat = await db.login("Pat");
      const refused = async (change: (s: Sheet) => Partial<Sheet>, me?: string | null) => {
        const s = sheet();
        const said = await save(db, pat, { ...s, ...change(s) }, me === undefined ? s.mom : me);
        return (await db.one("SELECT count(*) FROM games WHERE id = $1", [s.game])) === 0 ? said : `${said}, and something is left behind`;
      };
      const five = (s: Sheet) => ({ players: [...s.players, ...["C", "D", "E"].map((name) => ({ id: id(), name }))] });
      expect(await refused(five), "four at most").toBe("22023");
      expect(await refused(() => ({ players: [], scores: [] }), null), "and one at least").toBe("22023");
      expect(await refused((s) => ({ scores: Array.from({ length: 2001 }, (_, i) => ({ ...s.scores[0], label: `${i}` })) })), "not without end").toBe("22023");
      expect(await refused(() => ({}), id()), "I'm one of them").toBe("22023");
      expect(await refused((s) => ({ scores: [...s.scores, { ...s.scores[0], playerId: id() }] })), "a score for nobody saves nothing").toBe("23503");

      const s = sheet();
      await save(db, pat, { ...s, scores: [{ ...s.scores[0], enteredAt: "2099-01-01T00:00:00Z" }] }, s.mom);
      expect(await db.one("SELECT entered_at <= now() FROM score_entries WHERE game_id = $1", [s.game]), "a fast clock doesn't hold a score for good").toBe(true);
    },
    [
      { name: "any number of names", mutate: breakFunction(SAVE, "NOT BETWEEN 1 AND c_players", "NOT BETWEEN 1 AND 200"), fails: "four at most" },
      { name: "nobody playing", mutate: breakFunction(SAVE, "NOT BETWEEN 1 AND c_players", "NOT BETWEEN 0 AND c_players"), fails: "and one at least" },
      { name: "any number of scores", mutate: breakFunction(SAVE, "jsonb_array_length(p_scores) > c_scores", "false"), fails: "not without end" },
      { name: "me, whoever that is", mutate: breakFunction(SAVE, "IF NOT FOUND THEN RAISE EXCEPTION 'that is not one of the players'", "IF false THEN RAISE EXCEPTION 'that is not one of the players'"), fails: "I'm one of them" },
      { name: "the phone's own time", mutate: breakFunction(SAVE, "LEAST(s.\"enteredAt\", clock_timestamp())", "s.\"enteredAt\""), fails: "a fast clock" },
    ],
  );

  rule(
    "124: the name you pick is a new account's, and nobody else's",
    async (db) => {
      const [pat, kim, lee] = [await newcomer(db, "Pat"), await newcomer(db, "Kim"), await newcomer(db, "Lee")];
      const a = sheet();
      await save(db, pat, a, a.mom);
      expect(await account(db, pat), "the player you are").toEqual({ name: "Mom", chosen: true });
      const b = sheet();
      expect(await save(db, kim, b, null), "not playing, and new: a name is needed").toBe("55000 your_name_needed");
      expect(await db.one("SELECT count(*) FROM games WHERE id = $1", [b.game]), "and nothing is saved without it").toBe(0);
      await save(db, kim, b, null, " Kim B ");
      expect(await account(db, kim), "or the one you type").toEqual({ name: "Kim B", chosen: true });
      expect(await db.one("SELECT count(*) FROM game_players WHERE game_id = $1 AND account_id IS NOT NULL", [b.game]), "who isn't a player").toBe(0);
      const c = sheet();
      await db.as(lee, "UPDATE accounts SET display_name = 'Lee' WHERE id = $1", [lee.id]);
      await save(db, lee, c, c.mom);
      expect((await account(db, lee)).name, "someone with a name keeps it").toBe("Lee");
      expect(await save(db, lee, sheet(), null), "and isn't asked for one").toBe("accepted");
    },
    [
      { name: "the name isn't taken", mutate: breakFunction(SAVE, "UPDATE public.accounts SET display_name = v_name WHERE id = v_me;", ""), fails: "the player you are" },
      { name: "it is saved with no name", mutate: breakFunction(SAVE, "IF v_name IS NULL THEN", "IF false THEN"), fails: "a name is needed" },
      { name: "everyone is renamed", mutate: breakFunction(SAVE, "IF v_named IS NULL THEN", "IF v_named IS NULL OR v_name IS NOT NULL THEN"), fails: "keeps it" },
    ],
  );
});

const HOLES = JSON.stringify({ units: { count: 3, labels: ["1", "2", "3"], metadata: { par: [4, 4, 4], handicap_index: [1, 2, 3] } } });
/** Zed's round with no crew: Zed, Bob and two more, everything golf can hold in it. */
async function golf(db: GuardDb, zed: Login, type: "gtt_stroke_play" | "gtt_match_play" | "gtt_skins") {
  const game = await newGame(db, zed, { owner_account_id: zed.id, game_type_id: type, entry_mode: type === "gtt_stroke_play" ? "score" : "outcome", scorecard_schema: HOLES });
  const seats = { zed: id(), bob: id(), jo: id(), lu: id() };
  const [a, b, match] = [id(), id(), id()];
  const group = type === "gtt_match_play" ? [a, b, a, b] : type === "gtt_skins" ? [a, a, a, a] : [];
  await db.as(zed, "SELECT save_game_setup($1, 1, $2)", [game, JSON.stringify({
    groups: type === "gtt_stroke_play" ? [] : type === "gtt_skins" ? [{ id: a }] : [{ id: a, strokes: 2 }, { id: b }],
    players: Object.entries(seats).map(([name, seat], i) => ({ id: seat, name: name[0].toUpperCase() + name.slice(1), seat: i, accountId: name === "zed" ? zed.id : null, groupId: group[i], strokes: type === "gtt_stroke_play" ? i : null })),
    matches: type === "gtt_match_play" ? [{ id: match, number: 1, aGroupId: a, bGroupId: b }] : [],
    scoring: true,
  })]);
  for (const hole of [1, 2, 3]) {
    if (type === "gtt_stroke_play") for (const [i, s] of Object.values(seats).entries()) await db.as(zed, "INSERT INTO score_entries (game_id, player_id, unit_label, value) VALUES ($1, $2, $3, $4)", [game, s, `${hole}`, 3 + i]);
    if (type === "gtt_match_play") await db.as(zed, "INSERT INTO match_hole_outcomes (game_id, match_id, hole_number, result) VALUES ($1, $2, $3, $4)", [game, match, hole, hole === 2 ? "halved" : "side_a"]);
    if (type === "gtt_skins") await db.as(zed, "INSERT INTO skins_hole_outcomes (game_id, grouping_id, hole_number, result, winner_player_id) VALUES ($1, $2, $3, $4, $5)", [game, a, hole, hole === 2 ? "tied" : "won", hole === 2 ? null : seats.jo]);
  }
  const played = Object.values(seats).map((playerId, i) => ({ playerId, valueKind: "points", rawScore: 9 - i, position: i + 1 }));
  const finish = () => db.as(zed, "SELECT finish_game($1, (SELECT setup_version FROM games WHERE id = $1), game_scores_key($1), $2)", [game, JSON.stringify(played)]);
  return { game, seats, finish };
}
/** Every row that says what was played, and where everyone sat. */
async function played(db: GuardDb, game: string) {
  const all: Record<string, unknown> = {};
  for (const t of ["score_entries", "match_hole_outcomes", "skins_hole_outcomes", "game_results", "play_groups", "game_matches", "cleared_cells"])
    all[t] = await db.sql(`SELECT to_jsonb(x) AS row FROM ${t} x WHERE game_id = $1 ORDER BY to_jsonb(x)::text`, [game]);
  all.seats = await db.sql("SELECT id, play_group_id, handicap_strokes, seat FROM game_players WHERE game_id = $1 ORDER BY seat", [game]);
  all.game = await db.sql("SELECT status, started_at, finished_at, config, modifiers, scorecard_schema, entry_mode FROM games WHERE id = $1", [game]);
  return all;
}
const who = async (db: GuardDb, game: string) =>
  (await db.sql<{ n: string; p: string | null; a: string | null }>("SELECT gp.name AS n, gp.person_id AS p, gp.account_id AS a FROM game_players gp WHERE gp.game_id = $1 ORDER BY gp.seat", [game])).map((r) => r.p ?? r.n);
const put = (db: GuardDb, l: Login, game: string, crew: string, seats: { id: string; personId?: string }[] = []) =>
  refusal(db.as(l, "SELECT put_game_in_crew($1, $2, $3)", [game, crew, JSON.stringify(seats)]));

describe("a game gets a crew", () => {
  rule(
    "125: what was played stays exactly as it was",
    async (db) => {
      const w = await world(db);
      const [zed, zedP] = await member(db, w.crew, "Zed");
      for (const type of ["gtt_stroke_play", "gtt_match_play", "gtt_skins"] as const) {
        for (const done of [false, true]) {
          const g = await golf(db, zed, type);
          if (done) await g.finish();
          const before = await played(db, g.game);
          const rows = Object.values(before).flat().length;
          expect(rows, "there is something to lose").toBeGreaterThan(done ? 11 : 7);
          expect(await put(db, zed, g.game, w.crew, [{ id: g.seats.bob, personId: w.p.bob }, { id: g.seats.lu, personId: w.p.ivy }])).toBe("accepted");
          expect(await played(db, g.game), `${type}, ${done ? "finished" : "on"}: the same rows`).toEqual(before);
          expect(await who(db, g.game), "me, two people and a name").toEqual([zedP, w.p.bob, "Jo", w.p.ivy]);
        }
      }
    },
    [
      { name: "the scores are lost", mutate: breakFunction(GIVE, "INSERT INTO public.game_organizers", "DELETE FROM public.score_entries WHERE game_id = p_game_id; INSERT INTO public.game_organizers"), fails: "the same rows" },
      { name: "strokes are lost", mutate: breakFunction(GIVE, "account_id = NULL\n", "account_id = NULL, handicap_strokes = NULL\n"), fails: "the same rows" },
      { name: "my own seat stays a name", mutate: breakFunction(GIVE, "p.account_id = x.account_id", "false"), fails: "me, two people and a name" },
      { name: "the match is ignored", mutate: breakFunction(GIVE, "COALESCE(p.id, s.\"personId\")", "p.id"), fails: "me, two people and a name" },
    ],
  );

  rule(
    "126: only its owner puts it in a crew, one they are in",
    async (db) => {
      const w = await world(db);
      const [zed, zedP] = await member(db, w.crew, "Zed");
      const g = await golf(db, zed, "gtt_stroke_play");
      const bob = [{ id: g.seats.bob, personId: w.p.bob }];
      const elsewhere = await db.one<string>("SELECT id FROM crews WHERE name = 'Elsewhere'");
      const eveP = await db.one<string>("SELECT id FROM people WHERE crew_id = $1", [elsewhere]);
      expect(await put(db, w.ann, g.game, w.crew), "not an admin of the crew it would go in").toBe("42501");
      expect(await put(db, w.eve, g.game, elsewhere), "not a stranger").toBe("42501");
      expect(await put(db, zed, g.game, elsewhere), "not into a crew they aren't in").toBe("42501");
      expect(await put(db, w.eve, id(), elsewhere), "and a game that isn't there says the same").toBe("42501");
      await db.sql("UPDATE crews SET archived_at = now() WHERE id = $1", [w.crew]);
      expect(await put(db, zed, g.game, w.crew), "nor one that is archived").toBe("42501");
      await db.sql("UPDATE crews SET archived_at = NULL WHERE id = $1", [w.crew]);
      expect(await put(db, zed, g.game, w.crew, [{ id: g.seats.jo, personId: eveP }]), "someone from another crew").toBe("55000 person_not_current");
      expect(await put(db, zed, g.game, w.crew, [...bob, { id: g.seats.jo, personId: w.p.bob }]), "one person as two players").toBe("55000 person_twice");
      expect(await put(db, zed, g.game, w.crew, [{ id: g.seats.jo, personId: zedP }]), "me as someone else too").toBe("55000 person_twice");
      expect(await put(db, zed, g.game, w.crew, [{ id: w.seat[w.crewGame].cat, personId: w.p.bob }]), "another game's player").toBe("22023");
      expect(await db.sql("SELECT crew_id FROM games WHERE id = $1", [g.game]), "refused is unchanged").toEqual([{ crew_id: null }]);
      expect(await db.rowsAs(w.dan, "SELECT id FROM games WHERE id = $1", [g.game]), "the crew can't see it yet").toEqual([]);

      expect(await put(db, zed, g.game, w.crew, bob), "its owner").toBe("accepted");
      expect(await db.rowsAs(w.dan, "SELECT id FROM games WHERE id = $1", [g.game]), "now the crew sees it").toHaveLength(1);
      expect((await db.sql<{ n: string }>("SELECT a.display_name AS n FROM home_items h JOIN accounts a ON a.id = h.account_id WHERE h.game_id = $1 ORDER BY 1", [g.game])).map((r) => r.n), "and it's on the Home of those in it").toEqual(["Bob", "Zed"]);
      expect(await refusal(db.as(zed, "INSERT INTO score_entries (game_id, player_id, unit_label, value) VALUES ($1, $2, '4', 4)", [g.game, g.seats.jo])), "its owner still runs it").toBe("accepted");
      expect(await db.sql("SELECT person_id FROM game_organizers WHERE game_id = $1", [g.game]), "as its organizer").toEqual([{ person_id: zedP }]);

      expect(await put(db, zed, g.game, w.crew, []), "sent twice, the second does nothing").toBe("accepted");
      expect(await who(db, g.game)).toEqual([zedP, w.p.bob, "Jo", "Lu"]);
      const other = await db.oneAs<string>(zed, "SELECT create_crew('Another')");
      expect(await put(db, zed, g.game, other), "it never moves to another").toBe("55000 game_has_crew");
    },
    [
      { name: "anyone who can name it", mutate: breakFunction(HOLD, "AND g.owner_account_id = (SELECT auth.uid())", "AND g.id IS NOT NULL"), fails: "not an admin of the crew" },
      { name: "an archived crew", mutate: breakFunction(PUT, " AND NOT m.crew_archived", ""), fails: "nor one that is archived" },
      { name: "nobody checks the pool", mutate: run("DROP TRIGGER in_pool ON game_players"), fails: "someone from another crew" },
      { name: "any seat will do", mutate: breakFunction(GIVE, "WHERE NOT EXISTS (SELECT 1 FROM public.game_players gp WHERE gp.id = s.id AND gp.game_id = p_game_id)", "WHERE false"), fails: "another game's player" },
      { name: "nobody runs it", mutate: breakFunction(GIVE, "INSERT INTO public.game_organizers (game_id, person_id, granted_by) VALUES (p_game_id, p_by, p_by) ON CONFLICT DO NOTHING;", ""), fails: "as its organizer" },
      { name: "the second is refused", mutate: breakFunction(PUT, "IF v_has = p_crew_id THEN RETURN; END IF;", ""), fails: "sent twice" },
      { name: "it says it moved", mutate: breakFunction(PUT, "IF v_has IS NOT NULL THEN RAISE EXCEPTION 'this game has a crew' USING ERRCODE = '55000', HINT = 'game_has_crew'; END IF;", "IF v_has IS NOT NULL THEN RETURN; END IF;"), fails: "it never moves" },
    ],
  );

  rule(
    "127: a new crew from a game invites the names given an email",
    async (db) => {
      const zed = await db.login("Zed");
      const pat = await db.login("Pat");
      const g = await golf(db, zed, "gtt_skins");
      await g.finish();
      const before = await played(db, g.game);
      const make = (l: Login, people: Record<string, unknown>[] = []) => db.oneAs<string>(l, "SELECT create_crew_from_game($1, 'Skins', 'orange', 'home', $2)", [g.game, JSON.stringify(people)]);
      const crews = () => db.one<number>("SELECT count(*) FROM crews");
      const bob = { id: g.seats.bob, name: "Bobby", email: " Pat@guard.test ", role: "admin" };
      expect(await refusal(make(pat)), "only its owner").toBe("42501");
      expect(await refusal(make(zed, [bob, { id: g.seats.jo, name: "Jo", email: "pat@guard.test" }])), "one email, two names").toBe("55000 email_in_crew");
      expect(await refusal(make(zed, [{ id: g.seats.jo, name: "Jo", email: "zed@guard.test" }])), "the maker's own").toBe("55000 email_in_crew");
      expect(await refusal(make(zed, [{ id: g.seats.jo, name: "Jo", email: "jo" }])), "not an email").toBe("55000 email_invalid");
      expect(await crews(), "refused, no crew is left behind").toBe(0);

      const crew = await make(zed, [bob, { name: "Fran", email: "fran@guard.test" }]);
      const people = await db.sql<{ id: string; name: string }>("SELECT id, name, state, role, account_id IS NOT NULL AS login FROM people WHERE crew_id = $1 ORDER BY name", [crew]);
      expect(people.map(({ id: _, ...p }) => p), "the maker runs it; everyone else is invited, an account or not").toEqual([
        { name: "Bobby", state: "pending", role: "admin", login: false },
        { name: "Fran", state: "pending", role: "member", login: false },
        { name: "Zed", state: "member", role: "admin", login: true },
      ]);
      expect(await db.rowsAs(pat, "SELECT id FROM crews WHERE id = $1", [crew]), "they see nothing until they tap Join").toEqual([]);
      expect(await db.one("SELECT count(*) FROM private.invite_sends"), "no email is sent").toBe(0);
      expect(await who(db, g.game), "a name with no email stays a name").toEqual([people[2].id, people[0].id, "Jo", "Lu"]);
      expect(await played(db, g.game), "and the round is as it was").toEqual(before);

      expect(await make(zed, [bob]), "sent again: the same crew").toBe(crew);
      expect(await crews()).toBe(1);
      const link = await db.oneAs<string>(zed, "SELECT person_invite($1)", [people[0].id]);
      await db.as(pat, "SELECT accept_invite($1)", [link]);
      expect(await db.rowsAs(pat, "SELECT id FROM games WHERE id = $1", [g.game]), "after Join the game is theirs too").toHaveLength(1);
    },
    [
      { name: "anyone who can name it", mutate: breakFunction(HOLD, "AND g.owner_account_id = (SELECT auth.uid())", "AND g.id IS NOT NULL"), fails: "only its owner" },
      { name: "an account is in at once", mutate: breakFunction(ADD, "IF r.role = 'admin' THEN", "UPDATE public.people SET state = 'member', account_id = (SELECT u.id FROM auth.users u WHERE u.email = lower(btrim(r.email))) WHERE id = v_person AND r.name = 'Bobby'; IF r.role = 'admin' THEN"), fails: "everyone else is invited" },
      { name: "the role is dropped", mutate: breakFunction(ADD, "r.role = 'admin'", "false"), fails: "everyone else is invited" },
      { name: "nobody takes their seat", mutate: breakFunction(ADD, "IF r.id IS NOT NULL THEN", "IF false THEN"), fails: "a name with no email" },
      { name: "again makes another", mutate: breakFunction(MAKE, "IF v_crew IS NOT NULL THEN RETURN v_crew; END IF;", "IF v_crew IS NOT NULL THEN RETURN public.create_crew(p_name, p_color, p_mark); END IF;"), fails: "the same crew" },
    ],
  );
});

describe("which crew is this", () => {
  /** Cat's own game with these names typed in, beside Cat. */
  const typed = async (db: GuardDb, by: Login, names: string[], playing = true) => {
    const game = await newGame(db, by, { owner_account_id: by.id });
    if (playing) await db.sql("INSERT INTO game_players (game_id, name, account_id, seat) VALUES ($1, $2, $3, 0)", [game, by.name, by.id]);
    for (const n of names) await db.sql("INSERT INTO game_players (game_id, name, seat) VALUES ($1, $2, 1)", [game, n]);
    return game;
  };
  const found = async (db: GuardDb, l: Login, game: string) =>
    (await db.rowsAs<{ crew_id: string; person_id: string }>(l, "SELECT crew_id, person_id FROM crew_for_game($1)", [game])).map((r) => [r.crew_id, r.person_id]);

  rule(
    "128: a crew is suggested only when it is mine, and the only one with everyone in it",
    async (db) => {
      const w = await world(db);
      const ask = async (names: string[], by = w.cat, playing = true) => found(db, by, await typed(db, by, names, playing));
      const both = [[w.crew, w.p.bob], [w.crew, w.p.ivy]];
      expect((await ask([" BOB", "ivy "])).sort(), "everyone, whatever the capitals and spaces at the ends").toEqual(both.sort());
      expect(await ask(["Bob", "Nobody"]), "not everyone").toEqual([]);
      expect(await ask([]), "nobody but me").toEqual([]);
      expect(await ask(["Bob", "bob"]), "one person isn't two players").toEqual([]);
      expect(await ask(["Bob", "Cat"]), "another Cat isn't me").toEqual([]);
      expect(await ask(["Bob", "Cat"], w.cat, false), "but not playing, my name is mine").toHaveLength(2);
      expect(await ask(["The Crew"]), "a crew's own name is never looked at").toEqual([]);

      const own = await typed(db, w.cat, ["Bob"]);
      expect(await found(db, w.cat, own)).toHaveLength(1);
      expect(await found(db, w.bob, own), "someone else's game says nothing").toEqual([]);
      expect(await found(db, w.eve, own)).toEqual([]);

      // Another account's crew with the same names.
      const theirs = await db.one<string>("SELECT id FROM crews WHERE name = 'Elsewhere'");
      for (const n of ["Bob", "Ivy", "Rae"]) await db.as(w.eve, "SELECT add_person($1, $2, $3)", [theirs, n, `${n}.too@guard.test`]);
      expect(await ask(["Rae"]), "another account's crew is never suggested").toEqual([]);
      expect(await ask(["Bob", "Ivy"]), "and doesn't get in the way of mine").toHaveLength(2);

      // Two of mine that both match.
      const second = await db.oneAs<string>(w.cat, "SELECT create_crew('Second')");
      await db.as(w.cat, "SELECT add_person($1, 'Bob', 'bob.two@guard.test')", [second]);
      expect(await ask(["Bob"]), "two crews that match suggest nothing").toEqual([]);
      expect(await ask(["Bob", "Ivy"]), "one that has them all is still the one").toHaveLength(2);
      await db.sql("UPDATE crews SET archived_at = now() WHERE id = $1", [second]);
      expect(await ask(["Bob"]), "an archived one doesn't count").toEqual([[w.crew, w.p.bob]]);

      // Two people with one name, someone who left, someone only suggested.
      await db.as(w.dan, "SELECT suggest_person($1, 'Sam', 'sam@guard.test')", [w.crew]);
      expect(await ask(["Sam"]), "someone only suggested isn't in it").toEqual([]);
      await db.as(w.ann, "SELECT add_person($1, 'Ivy', 'ivy.two@guard.test')", [w.crew]);
      expect(await ask(["Ivy"]), "two people it could be").toEqual([]);

      await db.as(w.cat, "SELECT remove_person($1)", [w.p.cat]);
      expect(await ask(["Bob", "Gus"]), "a crew I've left isn't suggested").toEqual([]);
    },
    [
      { name: "capitals count", mutate: breakFunction(FIND, "n.name = lower(btrim(p.name))", "n.name = p.name"), fails: "whatever the capitals" },
      { name: "some of them will do", mutate: breakFunction(FIND, " AND count(DISTINCT f.person_id) = v_names - p_short", ""), fails: "not everyone" },
      { name: "one person fills two seats", mutate: breakFunction(FIND, "count(DISTINCT f.person_id)", "count(*)"), fails: "one person isn't two" },
      { name: "I am also someone else", mutate: breakFunction(FIND, " AND NOT (v_playing AND p.id = m.person_id)", ""), fails: "another Cat isn't me" },
      { name: "a crew's name counts", mutate: breakFunction(FIND, "ON n.name = lower(btrim(p.name))", "ON n.name IN (lower(btrim(p.name)), (SELECT lower(c.name) FROM public.crews c WHERE c.id = m.crew_id AND p.role = 'admin' AND p.name = 'Ann'))"), fails: "never looked at" },
      { name: "anyone's game answers", mutate: breakFunction(FIND, "g.owner_account_id = v_me AND ", ""), fails: "someone else's game" },
      { name: "every crew is looked at", mutate: breakFunction(FIND, "FROM private.my_people() m", "FROM (SELECT x.person_id, x.crew_id, x.crew_archived FROM private.my_people() x UNION ALL SELECT q.id, q.crew_id, false FROM public.people q WHERE q.name = 'Eve') m"), fails: "another account's crew" },
      { name: "the first that matches", mutate: breakFunction(FIND, " AND (SELECT count(*) FROM fits) = 1", ""), fails: "two crews that match" },
      { name: "an archived crew counts", mutate: breakFunction(FIND, "WHERE NOT m.crew_archived", "WHERE true"), fails: "an archived one" },
      { name: "someone suggested counts", mutate: breakFunction(FIND, "p.state IN ('member', 'pending')", "p.state <> 'former'"), fails: "someone only suggested" },
      { name: "it guesses between two", mutate: breakFunction(FIND, "max(f.people) = 1", "true"), fails: "two people it could be" },
      { name: "a crew I left counts", mutate: breakFunction(FIND, "FROM private.my_people() m", "FROM (SELECT q.id AS person_id, q.crew_id, c.archived_at IS NOT NULL AS crew_archived FROM public.people q JOIN public.crews c ON c.id = q.crew_id JOIN public.accounts a ON a.display_name = q.name WHERE a.id = v_me AND c.name <> 'Elsewhere') m"), fails: "a crew I've left" },
    ],
  );

  rule(
    "129: Not now is once, for that game",
    async (db) => {
      const w = await world(db);
      const [one, two] = [await typed(db, w.cat, ["Bob"]), await typed(db, w.cat, ["Bob"])];
      const version = () => db.one<number>("SELECT setup_version FROM games WHERE id = $1", [one]);
      const before = await version();
      const decline = async (l: Login) => (await db.as(l, "UPDATE games SET crew_declined = true WHERE id = $1", [one])).rowCount;
      expect(await decline(w.bob), "nobody says it for me").toBe(0);
      expect(await found(db, w.cat, one)).toHaveLength(1);
      expect(await decline(w.cat)).toBe(1);
      expect(await found(db, w.cat, one), "not asked again").toEqual([]);
      expect(await found(db, w.cat, two), "another game is").toHaveLength(1);
      expect(await version(), "it isn't a change to the setup").toBe(before);
      expect(await put(db, w.cat, one, w.crew), "and it can still go in").toBe("accepted");
    },
    [
      { name: "it asks again", mutate: breakFunction(FIND, " AND NOT g.crew_declined", ""), fails: "not asked again" },
      { name: "it counts as setup", mutate: breakFunction("private.setup_version_moves()", "'crew_declined',", "'x',"), fails: "a change to the setup" },
    ],
  );
});

describe("accounts", () => {
  rule(
    "130: the email check, for someone making a crew from their game",
    async (db) => {
      const w = await world(db);
      const ask = (l: Login, email: string, game = w.ownGame) => db.service("SELECT email_has_account_for_game($1, $2, $3) AS yes", [l.id, game, email]);
      expect([(await ask(w.cat, " Eve@guard.test ")).rows[0].yes, (await ask(w.cat, "nobody@guard.test")).rows[0].yes], "yes or no").toEqual([true, false]);
      expect(await refusal(ask(w.bob, "eve@guard.test")), "only for whoever's game it is").toBe("42501");
      expect(await refusal(ask(w.cat, "eve@guard.test", w.crewGame)), "and not once it has a crew").toBe("42501");
      expect(await refusal(db.as(w.cat, "SELECT email_has_account_for_game($1, $2, 'eve@guard.test')", [w.cat.id, w.ownGame])), "never from a login").toBe("42501");
      const crew = await db.oneAs<string>(w.cat, "SELECT create_crew('Mine')");
      for (let i = 2; i < 60; i++) await ask(w.cat, "x@guard.test");
      expect(await refusal(db.service("SELECT email_has_account($1, $2, 'eve@guard.test')", [w.cat.id, crew])), "one sixty an hour for both checks").toBe("55000 lookup_limit");
      expect(await refusal(ask(w.cat, "eve@guard.test"))).toBe("55000 lookup_limit");
    },
    [
      { name: "anyone's game", mutate: breakFunction("public.email_has_account_for_game(uuid,uuid,text)", " AND g.owner_account_id = p_asker", ""), fails: "only for whoever's" },
      { name: "it isn't counted", mutate: breakFunction("private.count_lookups(uuid,integer)", "l.count + p_many <= c_per_hour OR", "true OR"), fails: "one sixty an hour" },
      { name: "a login asks", mutate: run("GRANT EXECUTE ON FUNCTION email_has_account_for_game(uuid, uuid, text) TO authenticated"), fails: "never from a login" },
    ],
  );

  rule(
    "131: while sign-ups are being tested, only an address on the list gets an account",
    async (db) => {
      const event = (email?: string) => `'${JSON.stringify({ user: { email, app_metadata: { provider: "google" } } })}'::jsonb`;
      const ask = async (email?: string) =>
        (await db.one<{ error?: { message: string } }>(`SELECT public.may_sign_up(${event(email)})`)).error?.message ?? "welcome";
      expect(await db.one("SELECT has_function_privilege('supabase_auth_admin', 'public.may_sign_up(jsonb)', 'EXECUTE')"), "Supabase's sign-in service can ask").toBe(true);
      expect(await ask("one@guard.test"), "an empty list lets nobody in").toBe("sign_ups_closed");
      await db.sql("INSERT INTO private.sign_up_allowlist (email) VALUES ('one@guard.test')");
      expect(await ask("One@guard.test"), "on the list, whatever the capitals").toBe("welcome");
      expect(await ask("two@guard.test"), "not on it").toBe("sign_ups_closed");
      expect(await ask(), "no address at all").toBe("sign_ups_closed");
      expect(await refusal(db.sql("INSERT INTO private.sign_up_allowlist (email) VALUES ('Two@guard.test')")), "typed with capitals it would never match, so it's refused").toBe("23514");
      const eve = await db.login("Eve");
      expect([await refusal(db.as(eve, `SELECT may_sign_up(${event("one@guard.test")})`)), await refusal(db.anon(`SELECT may_sign_up(${event("one@guard.test")})`))], "nobody asks who is on it").toEqual(["42501", "42501"]);
      expect([await refusal(db.as(eve, "SELECT * FROM private.sign_up_allowlist")), await refusal(db.service("SELECT * FROM private.sign_up_allowlist"))], "or reads it").toEqual(["42501", "42501"]);
    },
    [
      { name: "everyone is on it", mutate: breakFunction("public.may_sign_up(jsonb)", "WHERE a.email = lower(btrim(event -> 'user' ->> 'email'))", ""), fails: "not on it" },
      { name: "the sign-in service can't ask", mutate: run("REVOKE EXECUTE ON FUNCTION may_sign_up(jsonb) FROM supabase_auth_admin"), fails: "sign-in service can ask" },
      { name: "open when empty", mutate: breakFunction("public.may_sign_up(jsonb)", "IF EXISTS (", "IF NOT EXISTS (SELECT 1 FROM private.sign_up_allowlist) OR EXISTS ("), fails: "an empty list" },
      { name: "a login asks", mutate: run("GRANT EXECUTE ON FUNCTION may_sign_up(jsonb) TO authenticated"), fails: "nobody asks" },
      { name: "a login reads it", mutate: run("GRANT SELECT ON private.sign_up_allowlist TO authenticated", "CREATE POLICY p ON private.sign_up_allowlist FOR SELECT TO authenticated USING (true)"), fails: "or reads it" },
    ],
  );
});
