import type { GuardDb } from "./guardDb";
import { goLive, id, newGame, seat, world } from "./world";

/** One cell of each of the three tables, saved and cleared the way the app does: hole 7, unless another is named. */
export interface Cell {
  what: string;
  table: string;
  game: string;
  /** Two values the cell can hold. */
  values: [string, string];
  save: (value: string, when: string, hole?: number) => string;
  clear: (when: string, hole?: number) => string;
}

/** Games in the crew's competition, so that a save would queue standings. Bob runs them. */
export async function cells(db: GuardDb) {
  const w = await world(db);
  const inCup = { crew_id: w.crew, competition_id: w.comp, stage_id: w.stage };
  const stroke = w.compGame;
  const cat = w.seat[stroke].cat;
  const match = await newGame(db, w.bob, { ...inCup, game_type_id: "gtt_match_play", entry_mode: "outcome" });
  const sides = [await seat(db, match, { person_id: w.p.cat }), await seat(db, match, { person_id: w.p.bob })];
  const m = await db.one<string>("INSERT INTO game_matches (game_id, side_a_player_id, side_b_player_id) VALUES ($1, $2, $3) RETURNING id", [match, ...sides]);
  const skins = await newGame(db, w.bob, { ...inCup, game_type_id: "gtt_skins" });
  const group = await db.one<string>("INSERT INTO play_groups (id, game_id) VALUES ($1, $2) RETURNING id", [id(), skins]);
  const winner = await seat(db, skins, { person_id: w.p.cat, play_group_id: group });
  for (const g of [stroke, match, skins]) await goLive(db, g);
  const all: Cell[] = [
    {
      what: "a score", table: "score_entries", game: stroke, values: ["4", "5"],
      save: (v, t, hole = 7) => `INSERT INTO score_entries (game_id, player_id, unit_label, value, entered_at) VALUES ('${stroke}', '${cat}', '${hole}', ${v}, '${t}')
        ON CONFLICT (game_id, player_id, unit_label) DO UPDATE SET value = EXCLUDED.value, entered_at = EXCLUDED.entered_at`,
      clear: (t, hole = 7) => `SELECT clear_entry('${stroke}', '${hole}', '${t}', p_player_id => '${cat}')`,
    },
    {
      what: "a hole winner", table: "match_hole_outcomes", game: match, values: ["side_a", "halved"],
      save: (v, t, hole = 7) => `INSERT INTO match_hole_outcomes (game_id, match_id, hole_number, result, entered_at) VALUES ('${match}', '${m}', ${hole}, '${v}', '${t}')
        ON CONFLICT (match_id, hole_number) DO UPDATE SET result = EXCLUDED.result, entered_at = EXCLUDED.entered_at`,
      clear: (t, hole = 7) => `SELECT clear_entry('${match}', '${hole}', '${t}', p_match_id => '${m}')`,
    },
    {
      what: "a skin", table: "skins_hole_outcomes", game: skins, values: ["won", "tied"],
      save: (v, t, hole = 7) => `INSERT INTO skins_hole_outcomes (game_id, grouping_id, hole_number, result, winner_player_id, entered_at) VALUES ('${skins}', '${group}', ${hole}, '${v}', ${v === "won" ? `'${winner}'` : "NULL"}, '${t}')
        ON CONFLICT (grouping_id, hole_number) DO UPDATE SET result = EXCLUDED.result, winner_player_id = EXCLUDED.winner_player_id, entered_at = EXCLUDED.entered_at`,
      clear: (t, hole = 7) => `SELECT clear_entry('${skins}', '${hole}', '${t}', p_grouping_id => '${group}')`,
    },
  ];
  return { w, all, seats: { stroke: cat, sides, winner } };
}
