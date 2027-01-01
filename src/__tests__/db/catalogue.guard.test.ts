import { afterAll, describe, expect, it } from "vitest";
import { STORED_NAME_COLUMNS } from "@/lib/storedNames";
import { breakFunction, GuardDb, refusal, rule, run, type Login } from "./guardDb";
import { buildDatabase, GUARD_PREFIX, readMigrations } from "./guardTemplate";
import { goLive, id, newGame, world } from "./world";

/**
 * Section 16, the catalogue guards: each reads what is really in the database, so a new table, policy or
 * function can't be missed. The database is built with every one of the platform's automatic grants on.
 */

const list = async (db: GuardDb, text: string) => (await db.sql(text)).map((r) => Object.values(r).join(" "));
const OURS = "p.pronamespace IN ('public'::regnamespace, 'private'::regnamespace)";
const TABLES = "c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')";

/** Functions that never say anything about a container: their argument is a secret, or they are about the caller. */
const NOT_ABOUT_A_CONTAINER = [
  "private.crew_is_gone(timestamp with time zone)", // about a time, and no crew
  "private.purging()", // about the statement that is running
  "public.accept_invite(uuid)", // an invite's token
  "public.create_crew(text,text,text)",
  "public.my_crews()", // the caller's own crews (row 137)
  "public.my_deletion()", // the caller's own account (row 84)
  "public.my_waiting_invites()", // the caller's confirmed email, as the next two (row 164)
  "public.join_waiting_invite(uuid)",
  "public.decline_waiting_invite(uuid)",
  "public.invite_and_me(uuid)", // an invite's token (row 165)
  "public.invite_preview(uuid)", // an invite's token
  "public.register_push(text,text,text,text)",
  "public.request_to_join(uuid)", // a link's token
  "public.save_free_sheet(uuid,text,jsonb,jsonb,jsonb,uuid,text)", // the caller's own new game (row 122)
];
/** Uuid columns that point at nothing on purpose, and why. */
const NO_KEY: Record<string, string> = {
  "games.correction_id": "the copy it names is in `private` and points at the game, not the other way round (row 138)",
  "game_recredits.batch_id": "groups the rows of one re-credit; there is no batch table",
  "push_send_log.actor_person_id": "the log outlives what it is about",
  "push_send_log.competition_id": "the log outlives what it is about",
  "push_send_log.game_id": "the log outlives what it is about",
  "push_send_log.trip_id": "the log outlives what it is about",
};

/**
 * Keys to a person, a game or a crew with no index to find them by, and why. Deleting one reads the other table through
 * the index, or, without one, all of it, once for each person or game that goes (row 154).
 */
const NO_INDEX: Record<string, string> = {};

/** Everything a policy or a grant can get wrong by omission. */
async function catalogue(db: GuardDb) {
  expect(await list(db, `SELECT c.relname FROM pg_class c WHERE ${TABLES} AND NOT c.relrowsecurity`), "every table has row security on").toEqual([]);
  expect(await list(db, `SELECT c.relname FROM pg_class c WHERE ${TABLES} AND NOT has_table_privilege('service_role', c.oid, 'SELECT, INSERT, UPDATE, DELETE')`), "every table states its grants").toEqual([]);
  expect(
    await list(db, `SELECT c.relname, r, x FROM pg_class c, unnest(ARRAY['anon','authenticated']) r, unnest(ARRAY['TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) x WHERE ${TABLES} AND has_table_privilege(r, c.oid, x)`),
    "no client holds an automatic grant",
  ).toEqual([]);
  expect(await list(db, `SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p','v','m') AND has_any_column_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')`), "signed out reaches no table").toEqual([]);
  expect(await list(db, "SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v','m')"), "there are no views to get wrong").toEqual([]);
  expect(await list(db, "SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' AND cmd = 'ALL'"), "no policy is FOR ALL").toEqual([]);
  expect(await list(db, "SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' AND cmd = 'UPDATE' AND with_check IS NULL"), "every UPDATE policy checks the new row").toEqual([]);
  expect(await list(db, "SELECT t FROM unnest(ARRAY['crews','trips','competitions','games']) t WHERE has_table_privilege('authenticated', t, 'DELETE')"), "no client deletes a container").toEqual([]);
  expect(await list(db, "SELECT t FROM unnest(ARRAY['score_entries','match_hole_outcomes','skins_hole_outcomes']) t WHERE has_table_privilege('authenticated', t, 'DELETE')"), "no client deletes a score row").toEqual([]);
  expect(await list(db, "SELECT 'insert people' WHERE has_any_column_privilege('authenticated', 'people', 'INSERT') UNION ALL SELECT 'insert contacts' WHERE has_any_column_privilege('authenticated', 'person_contacts', 'INSERT') UNION ALL SELECT 'delete contacts' WHERE has_table_privilege('authenticated', 'person_contacts', 'DELETE')"), "people come and go through functions").toEqual([]);

  expect(await list(db, `SELECT p.oid::regprocedure FROM pg_proc p WHERE ${OURS} AND p.prosecdef AND NOT COALESCE(p.proconfig @> ARRAY['search_path=""'], false)`), "every definer function pins its search_path").toEqual([]);
  expect(await list(db, `SELECT p.oid::regprocedure FROM pg_proc p WHERE ${OURS} AND p.proname <> 'invite_preview' AND has_function_privilege('anon', p.oid, 'EXECUTE')`), "signed out runs only invite_preview").toEqual([]);
  expect(await list(db, `SELECT p.oid::regprocedure FROM pg_proc p WHERE ${OURS} AND p.prosrc LIKE '%pmdf.%'`), "no function reads a setting").toEqual([]);

  expect(await list(db, "SELECT p.oid::regprocedure FROM pg_proc p WHERE p.proname IN ('email_has_account', 'email_has_account_for_game', 'email_has_account_for_new_crew', 'may_sign_up', 'claim_events', 'finish_event', 'write_standings', 'purge_crew', 'enqueue', 'record_api_call', 'queue_invites', 'invite_send_address', 'invite_to_send', 'end_invite_send', 'stopped_emails', 'stop_invites', 'allow_invites', 'invites_stopped', 'postpone_event') AND has_function_privilege('authenticated', p.oid, 'EXECUTE')"), "a login can't ask what only our server may").toEqual([]);

  expect(await list(db, "SELECT t.tgrelid::regclass, t.tgname FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid WHERE NOT t.tgisinternal AND t.tgtype & 8 = 8 AND p.prosrc LIKE '%realtime.send(%' AND pg_get_triggerdef(t.oid) NOT LIKE '%private.purging()%'"), "a purge sends nothing about what it deletes").toEqual([]);

  const unkeyed = await list(db, `
    SELECT c.relname || '.' || a.attname FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
     WHERE ${TABLES} AND a.atttypid = 'uuid'::regtype AND a.attname LIKE '%\\_id'
       AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'f' AND a.attnum = ANY (k.conkey)) ORDER BY 1`);
  expect(unkeyed, "every id column has a foreign key, or a reason").toEqual(Object.keys(NO_KEY).sort());

  // The index has to start with the column that holds the id, and cover every row that has one: an index for some of
  // the rows, or one that starts with something else, isn't used.
  const unindexed = await list(db, `
    SELECT k.conrelid::regclass || '.' || a.attname FROM pg_constraint k
      JOIN pg_attribute r ON r.attrelid = k.confrelid AND r.attname = 'id'
      JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[array_position(k.confkey, r.attnum)]
     WHERE k.contype = 'f' AND k.connamespace IN ('public'::regnamespace, 'private'::regnamespace)
       AND k.confrelid IN ('public.people'::regclass, 'public.games'::regclass, 'public.crews'::regclass)
       AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = k.conrelid AND i.indisvalid AND i.indkey[0] = a.attnum
                          AND (i.indpred IS NULL OR pg_get_expr(i.indpred, i.indrelid) = format('(%I IS NOT NULL)', a.attname)))
     ORDER BY 1`);
  expect(unindexed, "every key to a person, a game or a crew has an index, or a reason").toEqual(Object.keys(NO_INDEX).sort());

  expect(
    await list(db, "SELECT conrelid::regclass, conname FROM pg_constraint WHERE contype = 'f' AND confrelid IN ('auth.users'::regclass, 'public.accounts'::regclass) AND confdeltype IN ('a', 'r') AND connamespace IN ('public'::regnamespace, 'private'::regnamespace)"),
    "no key stops an account being deleted",
  ).toEqual([]);

  // Every CHECK that lists words, against the library that owns the words.
  const checks: Record<string, string[]> = {};
  for (const { col, def } of await db.sql<{ col: string; def: string }>(`
    SELECT c.relname || '.' || a.attname AS col, pg_get_constraintdef(k.oid) AS def
      FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.conkey[1]
     WHERE ${TABLES} AND k.contype = 'c' AND cardinality(k.conkey) = 1 AND pg_get_constraintdef(k.oid) LIKE '%= ANY (ARRAY[%'`))
    checks[col] = [...def.matchAll(/'([^']*)'::text/g)].map((m) => m[1]).sort();
  const library = Object.fromEntries(Object.entries(STORED_NAME_COLUMNS).map(([col, names]) => [col, [...names].sort()]));
  expect(checks, "every stored name set is its library's").toEqual(library);
}

/** Every function a login can run, asked by someone with no part in the crew and by someone in it. */
async function answersAboutTheCaller(db: GuardDb) {
  const w = await world(db);
  const contest = id();
  const pick = await newGame(db, w.ann, { crew_id: w.crew, game_type_id: "gtt_pickem" });
  const annSeat = await db.one<string>("INSERT INTO game_players (game_id, person_id) VALUES ($1, $2) RETURNING id", [pick, w.p.ann]);
  await db.sql("INSERT INTO pickem_games (game_id, picks_opened_at) VALUES ($1, now())", [pick]);
  await db.sql("INSERT INTO pickem_slate_games (id, game_id, display_order, away_team, home_team) VALUES ($1, $2, 0, 'A', 'B')", [contest, pick]);
  const closed = await newGame(db, w.ann, { crew_id: w.crew, game_type_id: "gtt_pickem" });
  await db.sql("INSERT INTO pickem_games (game_id, picks_opened_at, picks_locked_at) VALUES ($1, now(), now())", [closed]);
  const g = w.compGame;
  const group = await db.one<string>("INSERT INTO play_groups (game_id) VALUES ($1) RETURNING id", [g]);
  const match = await db.one<string>("INSERT INTO game_matches (game_id, side_a_player_id) VALUES ($1, $2) RETURNING id", [g, w.seat[g].cat]);
  await goLive(db, g);
  await db.sql("UPDATE team_members SET is_captain = true WHERE person_id = $1", [w.p.cat]);
  const sam = await db.oneAs<string>(w.dan, "SELECT suggest_person($1, 'Sam', 'sam@guard.test')", [w.crew]);
  await db.as(w.ann, "SELECT add_person($1, 'Dan', 'dan.too@guard.test')", [w.crew]);
  await db.oneAs(w.dan, "SELECT suggest_person($1, 'Sid', 'sid@guard.test')", [w.crew]);
  const pat = await db.one<string>("INSERT INTO people (crew_id, name, state, left_at) VALUES ($1, 'Pat', 'former', now()) RETURNING id", [w.crew]);
  await db.sql("INSERT INTO game_players (game_id, name) VALUES ($1, 'Bob')", [w.ownGame]);
  const loose = await newGame(db, w.cat, { owner_account_id: w.cat.id });
  const almost = await newGame(db, w.cat, { owner_account_id: w.cat.id });
  await db.sql("INSERT INTO game_players (game_id, name, account_id) VALUES ($1, 'Cat', $2), ($1, 'Bob', NULL), ($1, 'Steve', NULL)", [almost, w.cat.id]);
  const spare = { trip: await db.oneAs<string>(w.ann, "SELECT create_trip($1, 'S')", [w.crew]), comp: await db.oneAs<string>(w.ann, "SELECT create_competition($1, 'S', 'cup', 'head_to_head')", [w.crew]), game: await newGame(db, w.ann, { crew_id: w.crew }) };

  // The caller's own sets: a call with no argument.
  const mine = ["my_people", "my_person_ids", "my_crew_ids", "my_active_crew_ids", "my_admin_crew_ids", "my_trip_ids", "my_competition_ids", "my_open_competition_ids", "visible_game_ids", "revealed_pickem_game_ids"];
  // Then by argument, and last the ones that change something. `by` is who gets a different answer.
  const asked: [string, string, Login?][] = [
    ["private.is_crew_admin(uuid)", `'${w.crew}'`],
    ["private.me_in(uuid)", `'${w.crew}'`],
    ["private.can_manage_trip(uuid)", `'${w.trip}'`],
    ["private.can_manage_competition(uuid)", `'${w.comp}'`],
    ["private.can_open_competition(uuid)", `'${w.comp}'`],
    ["private.can_see_game_row(uuid,uuid,uuid,uuid)", `'${w.crew}', NULL, '${w.comp}', NULL`],
    ["private.can_see_game(uuid)", `'${g}'`],
    ["private.can_manage_game_row(uuid,uuid,uuid,uuid,uuid)", `'${g}', '${w.crew}', NULL, '${w.comp}', NULL`],
    ["private.can_manage_game(uuid)", `'${g}'`],
    ["private.is_team_captain(uuid)", `'${w.red}'`, w.cat],
    ["private.score_access(uuid)", `'${g}'`],
    ["private.can_score(uuid,uuid,uuid)", `'${g}', '${w.seat[g].cat}', NULL`],
    ["private.can_score_match(uuid,uuid)", `'${g}', '${match}'`],
    ["private.can_score_grouping(uuid,uuid)", `'${g}', '${group}'`],
    ["private.can_listen(text)", `'crew:${w.crew}'`],
    ["private.pickem_picks_open(uuid)", `'${pick}'`],
    ["private.can_pick_for(uuid,uuid)", `'${pick}', '${annSeat}'`],
    ["public.my_access(text,uuid)", `'competition', '${w.comp}'`],
    ["public.crew_events(uuid,date,uuid,integer)", `'${w.crew}'`],
    ["public.crew_event_people(uuid,text,uuid,integer)", `'${w.comp}'`],
    ["public.shared_names(uuid,text[])", `'${w.crew}', '{Dan}'`],
    ["public.recredit_fingerprints(uuid)", `'${w.comp}'`],
    ["public.recredit_games(uuid,uuid,uuid,uuid,jsonb)", `'${w.comp}', '${w.p.cat}', NULL, '${w.red}', '[]'`],
    ["public.create_trip(uuid,text)", `'${w.crew}', 'T'`],
    ["public.create_competition(uuid,text,text,text,uuid)", `'${w.crew}', 'C', 'cup', 'head_to_head', NULL`],
    ["public.add_person(uuid,text,text)", `'${w.crew}', 'New', 'new@guard.test'`],
    ["public.suggest_person(uuid,text,text)", `'${w.crew}', 'Sug', 'sug@guard.test'`],
    ["public.review_suggested(uuid,boolean,uuid)", `'${sam}', true`],
    ["public.past_members(uuid,text,text,uuid,integer)", `'${w.crew}'`],
    ["public.people_waiting(uuid,timestamp with time zone,uuid,integer)", `'${w.crew}'`],
    ["public.invite_past_member(uuid,text)", `'${pat}', 'pat@guard.test'`],
    ["public.crew_invite(uuid,uuid)", `'${w.crew}'`],
    ["public.person_invite(uuid)", `'${w.p.ivy}'`],
    ["public.remove_person(uuid)", `'${w.p.gus}'`],
    ["public.game_scores_key(uuid)", `'${g}'`],
    ["public.save_game_setup(uuid,integer,jsonb)", `'${g}', 0, '{}'`],
    ["public.finish_game(uuid,integer,text,jsonb,jsonb)", `'${g}', 0, '', '[]', '[]'`],
    ["public.clear_entry(uuid,text,timestamp with time zone,uuid,uuid,uuid,uuid)", `'${g}', '1', now(), '${w.seat[g].cat}'`],
    ["public.reset_game(uuid,timestamp with time zone)", `'${g}'`],
    ["public.cancel_correction(uuid,uuid,boolean)", `'${g}', '${g}'`],
    ["public.remove_player(uuid,uuid)", `'${g}', '${w.seat[g].bob}'`],
    ["public.ask_to_finish(uuid)", `'${g}'`],
    ["public.crew_for_game(uuid)", `'${w.ownGame}'`, w.cat],
    ["public.crew_but_one(uuid)", `'${almost}'`, w.cat],
    ["public.crew_stats(uuid)", `'${w.crew}'`],
    ["public.make_crew(uuid,text,text,text,jsonb)", `'${w.crew}', 'Again', 'orange', 'home'`],
    ["public.put_game_in_crew(uuid,uuid,jsonb)", `'${w.ownGame}', '${w.crew}'`, w.cat],
    ["public.create_crew_from_game(uuid,text,text,text,jsonb,uuid)", `'${loose}', 'New', 'orange', 'home'`, w.cat],
    ["public.delete_trip(uuid)", `'${spare.trip}'`],
    ["public.delete_competition(uuid)", `'${spare.comp}'`],
    ["public.delete_game(uuid)", `'${spare.game}'`],
    ["public.delete_crew_now(uuid)", `'${w.crew}'`],
  ];
  const open = await list(db, `SELECT p.pronamespace::regnamespace || '.' || p.proname || '(' || array_to_string(p.proargtypes::regtype[], ',') || ')' FROM pg_proc p WHERE ${OURS} AND has_function_privilege('authenticated', p.oid, 'EXECUTE')`);
  expect(open.sort(), "every function a login can run is on this list").toEqual([...mine.map((f) => `private.${f}()`), ...asked.map(([f]) => f), ...NOT_ABOUT_A_CONTAINER].sort());

  const crewIds = (await db.sql<{ id: string }>("SELECT id FROM people WHERE crew_id = $1 UNION SELECT id FROM crews WHERE id = $1 UNION SELECT id FROM trips WHERE crew_id = $1 UNION SELECT id FROM competitions WHERE crew_id = $1 UNION SELECT id FROM games WHERE crew_id = $1", [w.crew])).map((r) => r.id);
  const answer = async (l: Login, call: string) => {
    try {
      const rows = await db.rowsAs(l, `SELECT * FROM ${call} x`);
      return JSON.stringify(rows.map((r) => Object.values(r)));
    } catch (e) {
      const { code } = e as { code?: string };
      if (code !== "42501" && code !== "55000") throw e;
      return `refused ${code}`;
    }
  };
  for (const f of mine) {
    const holds = async (l: Login) => crewIds.some((x) => (rows[l.name] ?? "").includes(x));
    const rows: Record<string, string> = { Ann: await answer(w.ann, `private.${f}()`), Eve: await answer(w.eve, `private.${f}()`) };
    expect([await holds(w.ann), await holds(w.eve)], `${f}: the crew's things for a member, none for an outsider`).toEqual([true, false]);
  }
  const NOTHING = ["[]", "[[false]]", "[[null]]", "[[null,null]]", '[["no",null,null]]', "refused 42501"];
  for (const [f, args, by] of asked) {
    const call = `${f.split("(")[0]}(${args})`;
    const outside = await answer(w.eve, call);
    expect(NOTHING, `${f}: an outsider learns nothing (got ${outside})`).toContain(outside);
    expect(await answer(by ?? w.ann, call), `${f}: and someone in it gets another answer`).not.toBe(outside);
  }
}

/** Dropped and made again in 021: who may run each now, read from the function itself. Dropping one drops its grants. */
const MADE_AGAIN = ["public.review_suggested(uuid,boolean,uuid)", "public.my_crews()", "public.create_crew_from_game(uuid,text,text,text,jsonb,uuid)"];
async function madeAgain(db: GuardDb) {
  for (const f of MADE_AGAIN) {
    const may = await list(db, `SELECT COALESCE(r.rolname, 'PUBLIC') FROM pg_proc p CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a LEFT JOIN pg_roles r ON r.oid = a.grantee WHERE p.oid = '${f}'::regprocedure AND a.grantee <> p.proowner ORDER BY 1`);
    expect(may, `${f}: a login, and nobody else`).toEqual(["authenticated"]);
  }
  expect(await list(db, "SELECT proname, count(*) FROM pg_proc WHERE proname IN ('review_suggested', 'my_crews', 'create_crew_from_game', 'invite_to_send') GROUP BY 1 HAVING count(*) > 1"), "the old form of each is gone").toEqual([]);
}

/**
 * The functions a migration drops and makes again without saying, in the same file, who may run them. The defaults above
 * close a new function to everyone, so one that says nothing stops working for whoever could run it before.
 */
const NO_GRANT_TO_STATE: Record<string, string> = {
  "20261227220000_014_golf.sql: private.finish_due": "only other functions call it, so nobody is granted it",
};
function grantsNotStated(sql: string): string[] {
  const code = sql.replace(/--.*$/gm, "");
  const named = (pattern: RegExp) => [...code.matchAll(pattern)].map((m) => m[1]);
  const made = new Set(named(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+([a-z_]+\.[a-z_]+)/g));
  const says = (word: string, f: string) => named(new RegExp(`(${word}[^;]*;)`, "g")).some((s) => s.includes(`${f}(`));
  const inLoop = (f: string) => code.includes(`'${f}(`) && /REVOKE ALL ON FUNCTION %s/.test(code);
  return [...new Set(named(/DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?([a-z_]+\.[a-z_]+)/g))]
    .filter((f) => made.has(f) && !((says("REVOKE ALL ON FUNCTION", f) || inLoop(f)) && says("GRANT EXECUTE ON FUNCTION", f)));
}

describe("a function dropped and made again", () => {
  rule("176: it can be run by whoever could run it before", madeAgain, [
    { name: "its grant is forgotten", mutate: run("REVOKE EXECUTE ON FUNCTION my_crews() FROM authenticated"), fails: "my_crews(): a login" },
    { name: "signed out may run it", mutate: run("GRANT EXECUTE ON FUNCTION review_suggested(uuid, boolean, uuid) TO anon"), fails: "review_suggested(uuid,boolean,uuid): a login" },
    { name: "everyone may", mutate: run("GRANT EXECUTE ON FUNCTION create_crew_from_game(uuid, text, text, text, jsonb, uuid) TO PUBLIC"), fails: "create_crew_from_game(uuid,text,text,text,jsonb,uuid): a login" },
    { name: "the old form is still there", mutate: run("CREATE FUNCTION review_suggested(uuid, boolean) RETURNS void LANGUAGE sql AS ''"), fails: "the old form of each is gone" },
  ]);
  it("every migration that does it states its grants", () => {
    const file = (grants: string) => `DROP FUNCTION IF EXISTS public.zebra();\nCREATE FUNCTION public.zebra() RETURNS void LANGUAGE sql AS '';\n${grants}`;
    const [revoke, grant] = ["REVOKE ALL ON FUNCTION public.zebra() FROM PUBLIC;", "GRANT EXECUTE ON FUNCTION public.zebra() TO authenticated;"];
    expect(["", revoke, grant, `-- ${revoke}\n${grant}`].map((g) => grantsNotStated(file(g)).length), "one that doesn't is found").toEqual([1, 1, 1, 1]);
    expect(grantsNotStated(file(`${revoke}\n${grant}`))).toEqual([]);
    expect(readMigrations().flatMap((m) => grantsNotStated(m.sql).map((f) => `${m.name}: ${f}`)), "or a reason").toEqual(Object.keys(NO_GRANT_TO_STATE));
  });
});

describe("the catalogue", () => {
  rule("grants, policies, functions, keys and names", catalogue, [
    { name: "a table with no row security", mutate: run("CREATE TABLE zebra (id int)", "GRANT ALL ON zebra TO service_role"), fails: "every table has row security on" },
    { name: "a table with no grant", mutate: run("CREATE TABLE zebra (id int)", "ALTER TABLE zebra ENABLE ROW LEVEL SECURITY"), fails: "every table states its grants" },
    { name: "signed out may empty a table", mutate: run("GRANT TRUNCATE ON games TO anon"), fails: "no client holds an automatic grant" },
    { name: "signed out reads a column", mutate: run("GRANT SELECT (name) ON crews TO anon"), fails: "signed out reaches no table" },
    { name: "a view", mutate: run("CREATE VIEW zebra AS SELECT * FROM crews"), fails: "there are no views" },
    { name: "a FOR ALL policy", mutate: run("CREATE POLICY bad ON teams TO authenticated USING (false)"), fails: "no policy is FOR ALL" },
    { name: "an UPDATE with no check", mutate: run("CREATE POLICY bad ON teams FOR UPDATE TO authenticated USING (false)"), fails: "checks the new row" },
    { name: "a client deletes games", mutate: run("GRANT DELETE ON games TO authenticated"), fails: "no client deletes a container" },
    ...["score_entries", "match_hole_outcomes", "skins_hole_outcomes"].map((t) => ({ name: `a client deletes from ${t}`, mutate: run(`GRANT DELETE ON ${t} TO authenticated`), fails: "no client deletes a score row" })),
    { name: "a client inserts people", mutate: run("GRANT INSERT (name) ON people TO authenticated"), fails: "people come and go through functions" },
    { name: "a definer function with no search_path", mutate: run("ALTER FUNCTION delete_trip(uuid) RESET search_path"), fails: "pins its search_path" },
    { name: "a login asks about any address", mutate: run("GRANT EXECUTE ON FUNCTION email_has_account(uuid, uuid, text) TO authenticated"), fails: "a login can't ask" },
    { name: "a login asks who has stopped invites", mutate: run("GRANT EXECUTE ON FUNCTION invites_stopped(text, text) TO authenticated"), fails: "a login can't ask" },
    { name: "a login spends the course count", mutate: run("GRANT EXECUTE ON FUNCTION record_api_call(text, integer) TO authenticated"), fails: "a login can't ask" },
    { name: "a function reads a setting", mutate: breakFunction("private.my_crew_ids()", "BEGIN RETURN QUERY", "BEGIN PERFORM current_setting('pmdf.x', true); RETURN QUERY"), fails: "no function reads a setting" },
    { name: "a delete a purge would tell of", mutate: run("DROP TRIGGER live_del ON game_players", "CREATE TRIGGER live_del AFTER DELETE ON game_players REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_game_signal('config')"), fails: "a purge sends nothing" },
    { name: "an id with no key", mutate: run("ALTER TABLE teams ADD COLUMN zebra_id uuid"), fails: "or a reason" },
    ...["people", "games", "crews"].map((t) => ({ name: `a new key to ${t} with no index`, mutate: run(`ALTER TABLE courses ADD COLUMN zebra_id uuid REFERENCES ${t} (id)`), fails: "has an index, or a reason" })),
    { name: "a key indexed for some of its rows", mutate: run("DROP INDEX games_by_crew"), fails: "has an index, or a reason" },
    { name: "a key that comes second in its index", mutate: run("DROP INDEX invites_by_creator", "CREATE INDEX zebra ON invites (crew_id, created_by)"), fails: "has an index, or a reason" },
    { name: "a key that holds an account", mutate: run("ALTER TABLE teams ADD COLUMN made_by uuid REFERENCES accounts (id)"), fails: "no key stops an account" },
    { name: "a word only the database knows", mutate: run("ALTER TABLE games DROP CONSTRAINT games_status_check", "ALTER TABLE games ADD CONSTRAINT games_status_check CHECK (status IN ('pending','active','complete','canceled','paused'))"), fails: "is its library's" },
  ]);

  rule("28: every function a login can run answers about the caller", answersAboutTheCaller, [
    { name: "a new function nobody listed", mutate: run("CREATE FUNCTION zebra(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT true'", "GRANT EXECUTE ON FUNCTION zebra(uuid) TO authenticated"), fails: "is on this list" },
    { name: "a helper that ignores the caller", mutate: breakFunction("private.can_open_competition(uuid)", "IF me.person_id IS NULL THEN RETURN false; END IF;", "IF me.person_id IS NULL THEN RETURN c.opened_at IS NOT NULL; END IF;"), fails: "an outsider learns nothing" },
    { name: "a set that ignores the caller", mutate: run("CREATE OR REPLACE FUNCTION private.my_trip_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS 'SELECT id FROM public.trips'"), fails: "none for an outsider" },
  ]);
});

/**
 * Row 35: functions are closed to clients twice, by the default privileges at the top of the baseline and by
 * the revoke at its end. Either alone is enough, and the test above must be able to fail when both are gone.
 */
describe("two lines of defence", () => {
  const DEFAULTS = /ALTER DEFAULT PRIVILEGES FOR ROLE postgres (IN SCHEMA public\s+)?REVOKE EXECUTE ON FUNCTIONS[^;]*;/g;
  const LOOP = /EXECUTE format\('REVOKE ALL ON FUNCTION %s FROM[^;]*;/g;
  const built: string[] = [];
  afterAll(async () => {
    for (const name of built) await (await GuardDb.open(name)).drop();
  });
  const without = async (...cuts: RegExp[]) => {
    const name = `${GUARD_PREFIX}cut${built.length}`;
    built.push(name);
    const migrations = readMigrations().map((m) => ({ ...m }));
    for (const cut of cuts) {
      expect(migrations[0].sql.match(cut)?.length, `found ${cut}`).toBeGreaterThan(0);
      migrations[0].sql = migrations[0].sql.replace(cut, cut === LOOP ? "NULL;" : "");
    }
    buildDatabase(name, migrations);
    const db = await GuardDb.open(name);
    return refusal(db.anon("SELECT purge_crew(gen_random_uuid())")).finally(() => db.close());
  };
  it("either one alone keeps clients out", async () => {
    expect(await without(DEFAULTS)).toBe("42501");
    expect(await without(LOOP)).toBe("42501");
  });
  it("without both, anyone runs the worker's functions", async () => {
    expect(await without(DEFAULTS, LOOP)).toBe("accepted");
  });
});
