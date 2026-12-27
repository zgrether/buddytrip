import { GAME_TYPE_DEFINITIONS } from "./gameTypes";
import { STARTING_POINT_IDS } from "./startingPoints";

/**
 * Every stored choice, by name (D42). One `const` array per set gives the type, the database CHECK and every
 * `Record` keyed by it. The database's copy is held equal to these by `catalogue.guard.test.ts`, so a change here
 * needs a migration in the same PR.
 *
 * Names only: a hex value or a label never goes in a row. What each name looks like is in BRAND_TOKENS.md and
 * docs/design/marks; what it is called on screen is in vocabulary.ts.
 */

export const CREW_ROLES = ["admin", "member"] as const;
export const PERSON_STATES = ["member", "pending", "suggested", "former"] as const;
export const JOIN_POLICIES = ["invite_only", "open"] as const;
/** BRAND_TOKENS.md, section 4. */
export const CREW_COLORS = ["red", "orange", "ochre", "lime", "green", "blue", "purple", "pink", "default"] as const;
/** The brand mark, then the 42 in `ds.CREW_MARKS`. */
export const CREW_MARKS = [
  "pmdf",
  "cards", "spade", "heart", "diamond", "dice-5", "golf", "flag-2", "ball-bowling", "chess-knight",
  "puzzle", "bike", "barbell", "trophy", "crown", "star", "bolt", "flame", "sparkles", "home", "beer",
  "glass-full", "mug", "pizza", "bowl", "campfire", "confetti", "microphone", "caravan", "car", "paw",
  "mountain", "sun", "moon", "leaf", "flower", "clover", "cactus", "butterfly", "umbrella",
  "christmas-tree", "compass", "map-pin",
] as const;
/** The files in docs/design/marks/person. */
export const PERSON_MARKS = [
  "alien", "anchor", "axe", "ball-american-football", "ball-baseball", "ball-basketball", "ball-bowling",
  "ball-football", "ball-tennis", "ball-volleyball", "barbell", "beer", "bike", "bolt", "brain", "burger",
  "cake", "campfire", "candy", "chef-hat", "chess-king", "chess-knight", "chess-queen", "cloud",
  "cloud-fog", "cloud-rain", "cloud-storm", "comet", "compass", "confetti", "crown", "diamond", "droplet",
  "dumbbell", "egg", "eye-off", "feather", "fish", "flag-2", "flame", "flower", "ghost", "glass-cocktail",
  "hand-two-fingers", "horse-toy", "ice-cream", "karate", "leaf", "leaf-maple", "mask", "medal",
  "mood-crazy-happy", "mood-happy", "mood-kid", "mood-sad", "mood-smile", "mood-surprised", "mood-tongue",
  "mood-wink", "moon", "mountain", "moustache", "mushroom", "pizza", "plant", "rainbow", "robot",
  "robot-face", "rocket", "run", "sailboat", "shield", "skull", "snowflake", "star", "stars", "sun",
  "sunglasses", "sunrise", "sunset", "sword", "swords", "target", "thumb-down", "thumb-up", "toilet-paper",
  "tornado", "tree", "trees", "trophy", "volcano", "wave-sine", "wind",
] as const;
/** BRAND_TOKENS.md, section 3. */
export const TEAM_COLOR_NAMES = ["red", "orange", "yellow", "lime", "green", "blue", "purple", "pink"] as const;

/** Who may enter scores on a trip or in a competition (D28 (6)). */
export const ENTRY_POLICIES = ["locked", "open"] as const;
export const COMPETITION_KINDS = ["cup", "series", "bracket"] as const;
export const STAGE_KINDS = ["head_to_head", "standings", "bracket", "series"] as const;
export const COMPETITION_STATUSES = ["upcoming", "active", "completed", "canceled"] as const;

export const GAME_STATUSES = ["pending", "active", "complete", "canceled"] as const;
export const ENTRY_MODES = ["score", "outcome"] as const;
/** v1 also stored `bracket_se`, `bracket_de` (retired: single or double is a setting) and `best_of_n` (no way to
 *  pick it). */
export const GAME_FORMATS = ["head_to_head", "matches", "bracket"] as const;
export const MATCH_STATUSES = ["pending", "active", "complete"] as const;
export const MATCH_RESULTS = ["a_win", "b_win", "halve"] as const;
export const HOLE_RESULTS = ["side_a", "side_b", "halved"] as const;
export const SKIN_RESULTS = ["won", "tied"] as const;
export const RESULT_VALUE_KINDS = ["rank", "points"] as const;

export const PICK_SIDES = ["away", "home"] as const;
export const SLATE_RESULTS = ["away", "home", "push", "canceled"] as const;
export const SLATE_STATUSES = ["scheduled", "in_progress", "final"] as const;
export const PICKEM_ROLL_UPS = ["team_totals", "individual_matches"] as const;
export const BRACKET_SIDES = ["main", "lower", "final", "consolation"] as const;

export const INVITE_KINDS = ["person", "crew_link"] as const;
/** An invite email to someone. None: nothing is on its way, and nothing went wrong. */
export const INVITE_SEND_STATES = ["sending", "failed"] as const;
export const HOME_ITEM_KINDS = ["game", "competition", "trip"] as const;
export const EVENT_KINDS = ["standings_compute", "push_send", "email_send", "crew_purge", "game_finish"] as const;
export const EVENT_STATUSES = ["queued", "claimed", "done", "dead"] as const;

export type CrewRole = (typeof CREW_ROLES)[number];
export type PersonState = (typeof PERSON_STATES)[number];
export type CrewColor = (typeof CREW_COLORS)[number];
export type CrewMark = (typeof CREW_MARKS)[number];
export type PersonMark = (typeof PERSON_MARKS)[number];
export type TeamColorName = (typeof TEAM_COLOR_NAMES)[number];
export type EntryPolicy = (typeof ENTRY_POLICIES)[number];
export type CompetitionKind = (typeof COMPETITION_KINDS)[number];
export type StageKind = (typeof STAGE_KINDS)[number];
export type CompetitionStatus = (typeof COMPETITION_STATUSES)[number];
export type GameStatus = (typeof GAME_STATUSES)[number];
export type GameFormat = (typeof GAME_FORMATS)[number];
export type InviteSendState = (typeof INVITE_SEND_STATES)[number];
export type EventKind = (typeof EVENT_KINDS)[number];

/** `table.column` in the database, and the array its CHECK holds. */
export const STORED_NAME_COLUMNS: Record<string, readonly string[]> = {
  "people.role": CREW_ROLES,
  "people.state": PERSON_STATES,
  "crews.join_policy": JOIN_POLICIES,
  "crews.color": CREW_COLORS,
  "crews.mark": CREW_MARKS,
  "accounts.avatar_mark": PERSON_MARKS,
  "teams.color": TEAM_COLOR_NAMES,
  "trips.entry_policy": ENTRY_POLICIES,
  "competitions.entry_policy": ENTRY_POLICIES,
  "competitions.kind": COMPETITION_KINDS,
  "competitions.status": COMPETITION_STATUSES,
  "competitions.starting_point": STARTING_POINT_IDS,
  "competition_stages.kind": STAGE_KINDS,
  "games.game_type_id": Object.keys(GAME_TYPE_DEFINITIONS),
  "games.status": GAME_STATUSES,
  "games.entry_mode": ENTRY_MODES,
  "games.competition_format": GAME_FORMATS,
  "game_matches.status": MATCH_STATUSES,
  "game_matches.result": MATCH_RESULTS,
  "match_hole_outcomes.result": HOLE_RESULTS,
  "skins_hole_outcomes.result": SKIN_RESULTS,
  "game_results.value_kind": RESULT_VALUE_KINDS,
  "pickem_games.roll_up": PICKEM_ROLL_UPS,
  "pickem_slate_games.result": SLATE_RESULTS,
  "pickem_slate_games.status": SLATE_STATUSES,
  "pickem_picks.pick": PICK_SIDES,
  "bracket_matches.bracket": BRACKET_SIDES,
  "invites.kind": INVITE_KINDS,
  "person_contacts.send_state": INVITE_SEND_STATES,
  "home_items.kind": HOME_ITEM_KINDS,
  "events.kind": EVENT_KINDS,
  "events.status": EVENT_STATUSES,
};
