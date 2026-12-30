import { describe, expect } from "vitest";
import { BROADCAST_TABLES } from "@/lib/broadcastTables";
import { breakFunction, noop, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { goLive, id, newGame, SCORE, seat, world, writeStandings } from "./world";

/** Section 16: live messages, standings, the worker's doors, and signals nobody can fake. */

interface Message {
  topic: string;
  payload: { kind: string; cells?: unknown[] | null };
}
/** What has been sent since the last look. */
async function sent(db: GuardDb): Promise<Message[]> {
  const rows = await db.sql("SELECT topic, payload FROM realtime.messages ORDER BY inserted_at, id");
  await db.sql("DELETE FROM realtime.messages");
  return rows as unknown as Message[];
}
const on = (messages: Message[], topic: string) => messages.filter((m) => m.topic === topic).map((m) => m.payload.kind);
const computes = (db: GuardDb) => db.one("SELECT count(*) FROM events WHERE kind = 'standings_compute' AND status = 'queued'");
const MOVE = "UPDATE games SET competition_id = $1, stage_id = $2 WHERE id = $3";

describe("live updates", () => {
  rule(
    "24: one message per game per statement",
    async (db) => {
      const w = await world(db);
      const [g, player] = [w.crewGame, w.seat[w.crewGame].cat];
      const topic = `game:${g}`;
      await goLive(db, g);
      await sent(db);
      const many = "INSERT INTO score_entries (game_id, player_id, unit_label, value) SELECT $1, $2, n::text, 4 FROM generate_series($3::int, $4::int) n";
      await db.as(w.cat, many, [g, player, 1, 3]);
      const small = (await sent(db)).filter((m) => m.topic === topic);
      expect(small.map((m) => m.payload.kind), "three cells, one message").toEqual(["scores"]);
      expect(small[0].payload.cells, "with the cells in it").toHaveLength(3);
      await db.as(w.cat, many, [g, player, 4, 288]);
      await sent(db);
      expect(await db.sql("DELETE FROM score_entries WHERE game_id = $1 RETURNING 1", [g])).toHaveLength(288);
      expect(on(await sent(db), topic), "288 cells, one message that says refetch").toEqual(["refetch"]);
    },
    [
      {
        name: "a message per row",
        mutate: run(
          "CREATE FUNCTION private.bad() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $m$ BEGIN PERFORM realtime.send(jsonb_build_object('kind', 'scores'), 'changed', 'game:' || NEW.game_id, true); RETURN NULL; END $m$",
          "DROP TRIGGER live_ins ON score_entries",
          "CREATE TRIGGER live_ins AFTER INSERT ON score_entries FOR EACH ROW EXECUTE FUNCTION private.bad()",
        ),
        fails: "three cells, one message",
      },
    ],
  );

  rule(
    "24b: every other change to a game is one message, named for what changed",
    async (db) => {
      const w = await world(db);
      const g = await newGame(db, w.bob, { crew_id: w.crew, trip_id: w.trip, game_type_id: "gtt_match_play" });
      const [a, b] = [await seat(db, g, { person_id: w.p.bob }), await seat(db, g, { person_id: w.p.cat })];
      const group = await db.one<string>("INSERT INTO play_groups (game_id) VALUES ($1) RETURNING id", [g]);
      const match = await db.one<string>("INSERT INTO game_matches (game_id, side_a_player_id, side_b_player_id) VALUES ($1, $2, $3) RETURNING id", [g, a, b]);
      await goLive(db, g);
      await db.sql("UPDATE games SET started_at = now() WHERE id = $1", [g]); // the first result's own message is row 48's
      await sent(db);
      const says = async (text: string, params: unknown[] = [g]) => {
        await db.as(w.bob, text, params);
        return on(await sent(db), `game:${g}`);
      };
      expect(await says("INSERT INTO match_hole_outcomes (game_id, match_id, hole_number, result) SELECT $1, $2, n, 'halved' FROM generate_series(1, 18) n", [g, match]), "18 match holes").toEqual(["outcomes"]);
      expect(await says("INSERT INTO skins_hole_outcomes (game_id, grouping_id, hole_number, result) SELECT $1, $2, n, 'tied' FROM generate_series(1, 18) n", [g, group]), "18 skins holes").toEqual(["outcomes"]);
      expect(await says("INSERT INTO game_results (game_id, player_id, value_kind) SELECT $1, p.id, 'rank' FROM game_players p WHERE p.game_id = $1"), "every result").toEqual(["results"]);
      expect(await says("UPDATE game_matches SET result = 'a_win' WHERE game_id = $1"), "a match's result").toEqual(["matches"]);
      expect(await says("UPDATE game_matches SET point_value = 2 WHERE game_id = $1"), "a match's setup").toEqual(["config"]);
      expect(await says("UPDATE game_players SET handicap_strokes = 3 WHERE game_id = $1"), "every handicap").toEqual(["config"]);
    },
    [
      { name: "holes send nothing", mutate: run("DROP TRIGGER live_ins ON match_hole_outcomes"), fails: "18 match holes" },
      { name: "a result reads as setup", mutate: breakFunction("private.broadcast_matches()", "- 'status' - 'result' - 'margin'", "", 2), fails: "a match's result" },
    ],
  );

  rule(
    "24c: every table that can hold a score sends, however it is written",
    async (db) => {
      const rows = await db.sql<{ tbl: string; events: number }>(
        `SELECT t.tgrelid::regclass::text AS tbl, bit_or(t.tgtype & 28)::int AS events
           FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
          WHERE p.pronamespace = 'private'::regnamespace AND p.proname LIKE 'broadcast%' GROUP BY 1`,
      );
      const sends = new Map(rows.map((r) => [r.tbl.replace("public.", ""), r.events]));
      // 4 insert, 8 delete, 16 update
      for (const table of BROADCAST_TABLES) expect(sends.get(table), `${table} sends`).toBe(28);
    },
    [{ name: "one that doesn't", mutate: run("DROP TRIGGER live_upd ON skins_hole_outcomes"), fails: "skins_hole_outcomes sends" }],
  );

  rule(
    "24d: a hole's winner and a skin go out with the change in the message",
    async (db) => {
      const w = await world(db);
      const g = await newGame(db, w.bob, { crew_id: w.crew, game_type_id: "gtt_match_play" });
      const [a, b] = [await seat(db, g, { person_id: w.p.bob }), await seat(db, g, { person_id: w.p.cat })];
      const group = await db.one<string>("INSERT INTO play_groups (game_id) VALUES ($1) RETURNING id", [g]);
      const match = await db.one<string>("INSERT INTO game_matches (game_id, side_a_player_id, side_b_player_id) VALUES ($1, $2, $3) RETURNING id", [g, a, b]);
      await goLive(db, g);
      const said = async (text: string, params: unknown[] = []) => {
        await sent(db);
        await db.as(w.bob, text, params);
        const mine = (await sent(db)).filter((m) => m.topic === `game:${g}` && m.payload.kind === "outcomes");
        expect(mine, "one message").toHaveLength(1);
        return mine[0].payload.cells as Record<string, unknown>[] | null;
      };
      const HOLE = "INSERT INTO match_hole_outcomes (game_id, match_id, hole_number, result, entered_at) VALUES ($1, $2, $3, $4, $5)";
      const [then, later, last] = [3, 2, 1].map((m) => new Date(Date.now() - m * 60_000).toISOString());
      const at = (cells: Record<string, unknown>[] | null) => cells!.map((c) => new Date(c.at as string).toISOString());

      const won = await said(HOLE, [g, match, 1, "side_a", then]);
      expect(won, "the hole, and who won it").toMatchObject([{ matchId: match, groupId: null, hole: 1, result: "side_a" }]);
      expect(at(won), "and when").toEqual([then]);
      expect(await said("UPDATE match_hole_outcomes SET result = 'halved', entered_at = $2 WHERE match_id = $1", [match, later]), "changed").toMatchObject([{ hole: 1, result: "halved" }]);
      const cleared = await said("SELECT clear_entry($1, '1', $2, p_match_id => $3)", [g, last, match]);
      expect(cleared, "cleared").toMatchObject([{ matchId: match, hole: 1, result: null }]);
      expect(at(cleared), "with the time of the clear").toEqual([last]);

      const SKIN = "INSERT INTO skins_hole_outcomes (game_id, grouping_id, hole_number, result, winner_player_id, entered_at) VALUES ($1, $2, $3, $4, $5, $6)";
      expect(await said(SKIN, [g, group, 1, "won", b, then]), "a skin, and whose").toMatchObject([{ matchId: null, groupId: group, hole: 1, result: "won", winnerId: b }]);
      const gone = await said("SELECT clear_entry($1, '1', $2, p_grouping_id => $3)", [g, last, group]);
      expect(gone, "a cleared skin").toMatchObject([{ groupId: group, hole: 1, result: null, winnerId: null }]);
      expect(at(gone), "with its time").toEqual([last]);

      await db.as(w.bob, HOLE, [g, match, 2, "side_b", then]);
      const reset = await said("SELECT reset_game($1, $2)", [g, last]);
      expect(reset, "a reset clears it").toMatchObject([{ matchId: match, hole: 2, result: null }]);
      expect(at(reset), "at the reset's time").toEqual([last]);
      expect(await said("INSERT INTO match_hole_outcomes (game_id, match_id, hole_number, result) SELECT $1, $2, n, 'halved' FROM generate_series(1, 41) n", [g, match]), "a large one says to look again").toBeNull();
    },
    [
      { name: "it only says something changed", mutate: breakFunction("private.broadcast_outcomes()", "count(*) <= 40", "false"), fails: "the hole, and who won it" },
      { name: "a clear reads as a result", mutate: breakFunction("private.broadcast_outcomes()", "'result', CASE WHEN TG_OP <> 'DELETE' THEN c.result END", "'result', c.result"), fails: "cleared" },
      { name: "a clear has the hole's time", mutate: breakFunction("private.broadcast_outcomes()", "x.match_id = (to_jsonb(c) ->> 'match_id')::uuid", "false"), fails: "with the time of the clear" },
      { name: "a cleared skin has the skin's time", mutate: breakFunction("private.broadcast_outcomes()", "x.grouping_id = (to_jsonb(c) ->> 'grouping_id')::uuid", "false"), fails: "with its time" },
      { name: "a reset has the hole's time", mutate: breakFunction("private.broadcast_outcomes()", "x.unit_label IS NULL OR", ""), fails: "at the reset's time" },
      { name: "however many", mutate: breakFunction("private.broadcast_outcomes()", "count(*) <= 40", "true"), fails: "a large one says to look again" },
    ],
  );

  rule(
    "25: one compute per stage",
    async (db) => {
      const w = await world(db);
      const s = w.seat[w.compGame];
      await goLive(db, w.compGame);
      await db.sql("DELETE FROM events");
      await sent(db);
      await db.as(w.cat, SCORE, [w.compGame, s.cat, "1", 4]);
      await db.as(w.bob, SCORE, [w.compGame, s.bob, "1", 5]);
      expect(await computes(db), "two scores, one compute").toBe(1);
      const topic = `competition:${w.comp}`;
      expect(on(await sent(db), topic), "nothing to the board yet").toEqual([]);
      await writeStandings(db, w.stage, [{ team_id: w.red, position: 1, points: 1 }]);
      expect(on(await sent(db), topic), "until the standings are written").toEqual(["standings"]);
    },
    [
      {
        name: "every write queues one",
        mutate: async (db) => {
          await db.mutateFunction("private.enqueue(text,jsonb,text,timestamptz)", "ON CONFLICT (kind, dedupe_key) WHERE status = 'queued' AND dedupe_key IS NOT NULL DO NOTHING", "");
          const index = await db.one<string>("SELECT indexname FROM pg_indexes WHERE tablename = 'events' AND indexdef LIKE '%UNIQUE%dedupe_key%'");
          await db.sql(`DROP INDEX ${index}`);
        },
        fails: "two scores, one compute",
      },
    ],
  );

  rule(
    "28: a message goes no wider than its readers",
    async (db) => {
      const w = await world(db);
      const crew = `crew:${w.crew}`;
      const status = (g: string) => db.as(w.bob, "UPDATE games SET status = 'active', scoring_enabled = true WHERE id = $1", [g]);
      const ofBob = await newGame(db, w.bob, { crew_id: w.crew });
      await sent(db);
      await status(ofBob);
      expect(on(await sent(db), crew), "a crew game's change goes to the crew").toEqual(["game"]);
      await status(w.tripGame);
      const trip = await sent(db);
      expect(on(trip, crew), "a trip game's doesn't").toEqual([]);
      expect(on(trip, `game:${w.tripGame}`)).toEqual(["game"]);
      await status(w.compGame);
      await sent(db);
      await db.as(w.bob, SCORE, [w.compGame, w.seat[w.compGame].bob, "1", 4]);
      const score = await sent(db);
      expect(on(score, `competition:${w.comp}`), "a score doesn't go to the competition").toEqual([]);
      expect(on(score, `game:${w.compGame}`)).toEqual(["scores"]);
    },
    [
      { name: "every game change goes to the crew", mutate: breakFunction("private.game_board_topic(games)", "WHEN g.trip_id IS NULL AND g.crew_id IS NOT NULL", "WHEN g.crew_id IS NOT NULL"), fails: "a trip game's doesn't" },
      { name: "scores go to the competition", mutate: breakFunction("private.broadcast_scores()", "  END LOOP;", "    PERFORM realtime.send('{\"kind\":\"scores\"}', 'changed', 'competition:' || (SELECT g.competition_id FROM public.games g WHERE g.id = r.game_id), true);\n  END LOOP;"), fails: "a score doesn't go to the competition" },
    ],
  );

  rule(
    "48: boards hear a move, and a cleared result un-starts",
    async (db) => {
      const w = await world(db);
      const g = await newGame(db, w.bob, { crew_id: w.crew, game_type_id: "gtt_match_play" });
      const a = await seat(db, g, { person_id: w.p.bob });
      const b = await seat(db, g, { person_id: w.p.cat });
      const [crew, comp] = [`crew:${w.crew}`, `competition:${w.comp}`];
      await sent(db);
      await db.as(w.bob, MOVE, [w.comp, w.stage, g]);
      const moved = await sent(db);
      expect([on(moved, crew), on(moved, comp)], "off one board and on to the other").toEqual([["game_removed"], ["game_added"]]);

      const row = async () => (await db.sql("SELECT status, started_at IS NOT NULL AS started FROM games WHERE id = $1", [g]))[0];
      const match = await db.one<string>("INSERT INTO game_matches (game_id, side_a_player_id, side_b_player_id) VALUES ($1, $2, $3) RETURNING id", [g, a, b]);
      const result = (r: string | null) => db.as(w.bob, "UPDATE game_matches SET result = $1 WHERE id = $2", [r, match]);
      await result("a_win");
      expect((await row()).started, "a result entered by hand starts it").toBe(true);
      await result(null);
      expect((await row()).started, "clearing it un-starts it").toBe(false);
      await db.as(w.bob, "UPDATE games SET pairings_published_at = now(), scoring_enabled = true WHERE id = $1", [g]);
      expect((await row()).status).toBe("pending");
      await db.as(w.bob, SCORE, [g, a, "1", 4]);
      expect(await row(), "the first score takes a pending game live").toEqual({ status: "active", started: true });
    },
    [
      { name: "a move isn't noticed", mutate: breakFunction("private.broadcast_game()", "IF v_old_board IS DISTINCT FROM v_board THEN", "IF false THEN"), fails: "off one board" },
      { name: "clearing isn't noticed", mutate: run("DROP TRIGGER unstarted_upd ON game_matches"), fails: "clearing it un-starts it" },
      { name: "the status is left alone", mutate: breakFunction("private.mark_started()", "THEN 'active' ELSE", "THEN 'pending' ELSE"), fails: "takes a pending game live" },
    ],
  );

  rule(
    "27: listening",
    async (db) => {
      const w = await world(db);
      const may = (l: Login, topic: string) => db.oneAs(l, "SELECT private.can_listen($1)", [topic]);
      const topics = [`game:${w.crewGame}`, `crew:${w.crew}`];
      for (const t of topics) expect([await may(w.dan, t), await may(w.eve, t)], `${t.split(":")[0]}: a member, not an outsider`).toEqual([true, false]);
      expect([await may(w.dan, `account:${w.dan.id}`), await may(w.ann, `account:${w.dan.id}`)], "an account's own, nobody else").toEqual([true, false]);
      expect([await may(w.dan, "crew:nope"), await may(w.dan, w.crew), await may(w.dan, `people:${w.crew}`), await may(w.dan, "")], "a malformed topic").toEqual([false, false, false, false]);
      // The same answer through the policy Realtime itself reads.
      await db.sql("SELECT realtime.send('{}', 'changed', $1, true)", [topics[1]]);
      const reads = async (l: Login) => (await db.as(l, [`SELECT set_config('realtime.topic', '${topics[1]}', true)`, "SELECT 1 FROM realtime.messages LIMIT 1"])).rows.length;
      expect([await reads(w.dan), await reads(w.eve)], "the policy asks it").toEqual([1, 0]);
    },
    [
      { name: "anyone hears a game", mutate: breakFunction("private.can_listen(text)", "THEN private.can_see_game(v_id)", "THEN true"), fails: "game: a member, not an outsider" },
      { name: "the policy asks nobody", mutate: run("ALTER POLICY pmdf_listen ON realtime.messages USING (true)"), fails: "the policy asks it" },
    ],
  );
});

const WORKER = {
  write_standings: "SELECT write_standings(0, 1, '[]')",
  finish_event: "SELECT finish_event(0, 1)",
  claim_events: "SELECT * FROM claim_events(1)",
  purge_crew: "SELECT purge_crew(gen_random_uuid())",
  invite_to_send: "SELECT invite_to_send(0, 1)",
  invite_send_address: "SELECT invite_send_address(0, 1)",
  "invite_to_send, with the hash": `SELECT invite_to_send(0, 1, '${"a".repeat(64)}', '${"b".repeat(64)}')`,
  end_invite_send: "SELECT end_invite_send(0, 1, 'sent')",
  postpone_event: "SELECT postpone_event(0, 1, now(), '')",
};

describe("the worker's doors", () => {
  rule(
    "26, 35: nobody but the worker",
    async (db) => {
      const eve = await db.login("Eve");
      for (const [name, call] of Object.entries(WORKER)) {
        expect(await refusal(db.as(eve, call)), `${name}: a login is refused`).toBe("42501");
        expect(await refusal(db.anon(call)), `${name}: signed out is refused`).toBe("42501");
        expect(await refusal(db.service(call)), `${name}: the worker isn't`).toBe("accepted");
      }
      expect(await refusal(db.as(eve, "SELECT 1 FROM events")), "no login reads the queue").toBe("42501");
      expect(await refusal(db.anon("SELECT * FROM invite_preview(gen_random_uuid())")), "signed out may preview an invite").toBe("accepted");
      const open = await db.sql("SELECT p.proname FROM pg_proc p WHERE p.pronamespace IN ('public'::regnamespace, 'private'::regnamespace) AND has_function_privilege('anon', p.oid, 'EXECUTE')");
      expect(open.map((r) => r.proname), "and nothing else").toEqual(["invite_preview"]);
    },
    [
      { name: "a login may write standings", mutate: run("GRANT EXECUTE ON FUNCTION write_standings(bigint, integer, jsonb) TO authenticated"), fails: "write_standings: a login is refused" },
      { name: "a login may read the queue", mutate: run("GRANT SELECT ON events TO authenticated"), fails: "no login reads the queue" },
      { name: "everyone may run everything", mutate: run("GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO PUBLIC"), fails: "a login is refused" },
    ],
  );

  rule(
    "26b: a claim is taken once, and given up after five tries",
    async (db) => {
      await db.sql("INSERT INTO events (kind, payload, run_after) VALUES ('standings_compute', '{}', now() - interval '1 minute'), ('standings_compute', '{}', now() + interval '1 hour')");
      const claim = async () => (await db.service("SELECT status FROM claim_events(10)")).rows.map((r) => r.status);
      expect(await claim(), "what is due, and only that").toEqual(["claimed"]);
      expect(await claim(), "not twice").toEqual([]);
      await db.sql("UPDATE events SET claimed_at = now() - interval '6 minutes', attempts = 5 WHERE status = 'claimed'");
      expect(await claim(), "five tries, then dead").toEqual(["dead"]);
    },
    [{ name: "a claimed one is claimed again", mutate: breakFunction("public.claim_events(integer)", "x.claimed_at < now() - interval '5 minutes'", "true"), fails: "not twice" }],
  );
});

describe("signals", () => {
  rule(
    "55: a login can't fake one",
    async (db) => {
      const w = await world(db);
      await db.sql("INSERT INTO game_organizers (game_id, person_id) VALUES ($1, $2)", [w.compGame, w.p.cat]);
      const forge = ["deleting", "detaching", "leaving", "recredit"].map((k) => `SELECT set_config('pmdf.${k}', '${w.comp}', false)`);
      await db.fresh(async (d) => {
        const raw = (text: string) => refusal(d.as(w.cat, text));
        expect(await raw("SELECT * FROM private.signals"), "reading them").toBe("42501");
        expect(await raw(`INSERT INTO private.signals VALUES (txid_current(), 'deleting_competition', '${w.comp}')`), "writing one").toBe("42501");
        expect(await raw(`SELECT private.signal_on('deleting_competition', '${w.comp}')`), "turning one on").toBe("42501");
        expect(await raw(`SELECT private.signaled('deleting_competition', '${w.comp}')`), "asking").toBe("42501");
        const out = `UPDATE games SET competition_id = NULL, stage_id = NULL WHERE id = '${w.compGame}'`;
        expect(await refusal(d.as(w.cat, [...forge, out])), "a setting takes no game out").toBe("42501");
        expect(await refusal(d.as(w.cat, [...forge, `UPDATE games SET trip_id = NULL WHERE id = '${w.compGame}'`])), "or off a trip").toBe("42501");
        expect(await refusal(d.as(w.cat, [...forge, `UPDATE game_results SET credited_team_id = '${w.blue}'`])), "or changes a credit").toBe("42501");
      });
      expect(await refusal(db.as(w.bob, MOVE, [null, null, w.compGame])), "the competition's organizer still moves one").toBe("accepted");
      expect(await refusal(db.as(w.bob, "SELECT delete_competition($1)", [w.tripComp])), "and deletes a competition").toBe("accepted");
      expect(await db.one("SELECT count(*) FROM private.signals"), "no signal is left behind").toBe(0);
    },
    [
      {
        name: "the deleting signal is a setting",
        mutate: breakFunction("private.game_home_guard()", "private.signaled('deleting_competition', OLD.competition_id)", "COALESCE(current_setting('pmdf.deleting', true) = OLD.competition_id::text, false)"),
        fails: "a setting takes no game out",
      },
      {
        name: "logins hold the table",
        mutate: run("GRANT SELECT, INSERT ON private.signals TO authenticated", "ALTER TABLE private.signals DISABLE ROW LEVEL SECURITY"),
        fails: "reading them",
      },
      { name: "logins may turn one on", mutate: run("GRANT EXECUTE ON FUNCTION private.signal_on(text, uuid) TO authenticated"), fails: "turning one on" },
      { name: "a signal is never removed", mutate: breakFunction("private.signal_off(text,uuid)", "WHERE txid", "WHERE false AND txid"), fails: "no signal is left behind" },
    ],
  );
});

describe("small functions", () => {
  rule(
    "the course service's daily count stops at the limit",
    async (db) => {
      const eve = await db.login("Eve");
      const call = async () => (await db.service("SELECT record_api_call('golf', 2) AS n")).rows[0].n;
      expect(await refusal(db.as(eve, "SELECT record_api_call('golf', 2)")), "no login uses up the day").toBe("42501");
      expect([await call(), await call(), await call()], "two calls, then no more").toEqual([1, 2, -1]);
      expect(await refusal(db.as(eve, "UPDATE api_usage_daily SET count = 0")), "no login resets it").toBe("42501");
    },
    [
      { name: "no limit", mutate: breakFunction("public.record_api_call(text,integer)", "u.count < p_limit", "true"), fails: "then no more" },
      { name: "any login counts", mutate: run("GRANT EXECUTE ON FUNCTION public.record_api_call(text, integer) TO authenticated"), fails: "no login uses up the day" },
    ],
  );

  rule(
    "a push endpoint moves only with its keys",
    async (db) => {
      const [zed, eve] = [await db.login("Zed"), await db.login("Eve")];
      const register = (l: Login, key: string) => refusal(db.as(l, "SELECT register_push('https://push.test/1', $1, 'auth')", [key]));
      const holder = () => db.one("SELECT account_id FROM push_subscriptions");
      expect(await register(zed, "key")).toBe("accepted");
      expect(await register(eve, "guess"), "naming the endpoint isn't enough").toBe("42501");
      expect(await holder()).toBe(zed.id);
      expect(await register(eve, "key"), "the same browser, signed in as someone else").toBe("accepted");
      expect(await holder()).toBe(eve.id);
    },
    [{ name: "anyone takes it", mutate: breakFunction("public.register_push(text,text,text,text)", "(cur.p256dh = p_p256dh AND cur.auth = p_auth)", "true"), fails: "naming the endpoint isn't enough" }],
  );

  rule(
    "keys hold on every table a client upserts",
    async (db) => {
      const w = await world(db);
      const other = await newGame(db, w.cat, { crew_id: w.crew });
      const group = id();
      await db.as(w.cat, "INSERT INTO play_groups (id, game_id) VALUES ($1, $2)", [group, w.crewGame]);
      const move = "UPDATE play_groups SET game_id = $1 WHERE id = $2";
      expect(await refusal(db.as(w.cat, move, [w.crewGame, group])), "the same key again is fine").toBe("accepted");
      expect(await refusal(db.as(w.cat, move, [other, group])), "another isn't").toBe("55000 key_changed");
    },
    [{ name: "keys move", mutate: noop("private.keep_keys()"), fails: "another isn't" }],
  );
});
