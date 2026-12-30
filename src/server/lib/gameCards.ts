import type { HomeGame } from "@/lib/home";
import { MATCHES, matchesOf, seatName, type MatchRow } from "./playedGames";

/** What a card of a game needs to know of it, on Home and on a crew's page: enough for its line, and to draw its sheet the moment it's opened. */

export interface CardRow {
  game_type_id: string | null;
  sheet: string | null;
  owner_account_id: string | null;
  entry_mode: HomeGame["entryMode"];
  config: HomeGame["config"];
  modifiers: HomeGame["modifiers"];
  scorecard_schema: HomeGame["scorecardSchema"];
  organizers: { person_id: string }[];
  players: Player[];
  groups: { id: string; display_name: string | null; handicap_strokes: number | null; created_at: string }[];
  /** Only of a live game. */
  matches?: MatchRow[];
  corrections_open: boolean;
  rules_for_today: string | null;
  scores: { player_id: string | null; play_group_id: string | null; unit_label: string; value: number | null; entered_at: string }[];
  holes?: { match_id: string; hole_number: number; result: HomeGame["holes"][number]["result"]; entered_at: string }[];
  skins?: { grouping_id: string; hole_number: number; result: "won" | "tied"; winner_player_id: string | null; entered_at: string }[];
}
interface Player {
  id: string;
  name: string | null;
  seat: number | null;
  account_id: string | null;
  play_group_id: string | null;
  handicap_strokes: number | null;
  created_at: string;
  account: { display_name: string } | null;
  person: { id: string; name: string; account_id: string | null; role: string } | null;
  listed: { name: string } | null;
}
export const PARTS = `game_type_id, sheet, owner_account_id, entry_mode, config, modifiers, scorecard_schema, corrections_open, rules_for_today, organizers:game_organizers(person_id),
  players:game_players(id, name, seat, account_id, play_group_id, handicap_strokes, created_at, account:accounts(display_name), person:people(id, name, account_id, role), listed:competition_names(name)),
  groups:play_groups(id, display_name, handicap_strokes, created_at)` as const;
export const SCORE = "player_id, play_group_id, unit_label, value, entered_at" as const;
/** Everything its card says, and its sheet shows. */
export const LIVE_PARTS = `${PARTS}, ${MATCHES},
  scores:score_entries(${SCORE}),
  holes:match_hole_outcomes(match_id, hole_number, result, entered_at),
  skins:skins_hole_outcomes(grouping_id, hole_number, result, winner_player_id, entered_at)` as const;
export const byMade = (a: { created_at: string; id: string }, b: { created_at: string; id: string }) =>
  a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

/**
 * Who I am in a game, and whether I run it, as `play.get` and `my_access` have it. A game on my own Home has my person in it;
 * on a crew's page I may only be watching, so `person` is who I am in the crew.
 */
export function toCard(row: CardRow, login: string, person?: { id: string; role: string }): HomeGame {
  const players = [...row.players].sort((a, b) => (a.seat ?? 1e6) - (b.seat ?? 1e6) || byMade(a, b));
  const me = players.find((p) => (p.person ? p.person.account_id : p.account_id) === login);
  const mine = person ?? me?.person;
  return {
    config: row.config,
    entryMode: row.entry_mode,
    modifiers: row.modifiers,
    scorecardSchema: row.scorecard_schema,
    players: players.map((p) => ({ id: p.id, name: seatName(p) ?? "", groupId: p.play_group_id, strokes: p.handicap_strokes })),
    groups: [...row.groups].sort(byMade).map((g) => ({ id: g.id, name: g.display_name, strokes: g.handicap_strokes })),
    matches: matchesOf(row.matches ?? []),
    holes: (row.holes ?? []).map((h) => ({ matchId: h.match_id, hole: h.hole_number, result: h.result, at: h.entered_at })),
    skins: (row.skins ?? []).map((s) => ({ groupId: s.grouping_id, hole: s.hole_number, result: s.result, winnerId: s.winner_player_id, at: s.entered_at })),
    meId: me?.id ?? null,
    manage: row.owner_account_id === login || (!!mine && (mine.role === "admin" || row.organizers.some((o) => o.person_id === mine.id))),
    correctionsOpen: row.corrections_open,
    hasRules: !!row.rules_for_today,
    scores: row.scores.map((s) => ({ unitId: (s.player_id ?? s.play_group_id)!, label: s.unit_label, value: s.value, at: s.entered_at })),
  };
}

