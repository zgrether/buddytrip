import type { ScoringModel } from "./gameTypes";
import type { SlateResult } from "./pickemScoring";
import type { MatchLevel } from "./matchPlay";

/**
 * THE APP'S VOCABULARY — the one home for its domain TERMS (#1619).
 *
 * Competition types, match states, result words, roles and the names of the
 * app's own actions: the words that mean one thing everywhere and have to be
 * spelled one way everywhere. One-off sentences stay inline in their
 * components; this holds terms, not copy.
 *
 * This consolidates what used to live in several places, each right on its own
 * terms and each guarded differently or not at all: `competitionWords.ts`,
 * `pickemResultWords.ts`, `MATCH_LEVEL_WORD` in `matchPlay.ts`, the result
 * words inside `ownStanding.ts`, the board's subtitle word, and a dozen inline
 * spellings (Re-credit, Side game, Withdrew, In review, Live, Final, the role
 * badges). The CLAUDE.md glossary records the DECISIONS behind these words —
 * the history, the landmines, the layer each rename touched — and points here
 * for the words themselves.
 *
 * `vocabulary.guard.test.ts` fails if a surface spells a term this file holds,
 * with two documented exceptions: generic words (Live, Final, Won, …) are
 * checked only as an exact standalone literal, and ROLES are not checked at all
 * — a role's label is spelled exactly like the stored value RLS compares
 * against, so no text check can tell the two apart.
 *
 * Display-string tier only. Nothing below the screen is renamed: stored values
 * (`scoring_model`, `pickem_slate_games.result = 'cancelled'`, the trip role
 * values) keep their spellings.
 */

// ── Competition types ─────────────────────────────────────────────────────────

/**
 * THE ONE PLACE a competition becomes a word on screen.
 *
 * In code it is a **competition** (the `competitions` table, `scoring_model`).
 * On screen it is a **Cup** when it is head to head and a **Tournament** when it
 * is points-based, teams or individuals (Zach, 2026-10-12; CLAUDE.md glossary,
 * *Container*). Never "Race" or "Tourney", and never a real event's name. A
 * bracket is a game FORMAT and is never called a tournament.
 */
export const COMPETITION_WORD = {
  match_play: "Cup",
  points: "Tournament",
} as const satisfies Record<ScoringModel, string>;

export type CompetitionWord = (typeof COMPETITION_WORD)[ScoringModel];

/** The kind's name, capitalised: titles, labels, buttons ("Cup settings").
 *  An unset model is head to head, the column's own default. */
export function competitionWord(model: ScoringModel | null | undefined): CompetitionWord {
  return COMPETITION_WORD[model ?? "match_play"];
}

/** The same word inside a sentence ("this tournament is played as individuals"). */
export function competitionNoun(model: ScoringModel | null | undefined): string {
  return competitionWord(model).toLowerCase();
}

/** A name field's example, following the type (Zach, on #1604's look). */
export const COMPETITION_NAME_EXAMPLE = {
  match_play: "e.g. The Turkey Cup",
  points: "e.g. The Yert Open",
} as const satisfies Record<ScoringModel, string>;

/** For a surface that can't know the kind, after the choice: a refusal, a
 *  notification setting, the rail's key for the trophy. */
export const EITHER_COMPETITION = "Cup or Tournament";

/**
 * THE CHOOSING FORM (Zach, 2026-10-12). Where someone is choosing a type — the
 * create panel's shape options, help that explains the two — the head-to-head
 * kind says what it is: **Head-to-Head Cup**. Everywhere after the choice it is
 * plain **Cup**. Tournament is the same word in both places.
 */
export const COMPETITION_CHOICE_WORD = {
  match_play: "Head-to-Head Cup",
  points: "Tournament",
} as const satisfies Record<ScoringModel, string>;

/**
 * THE UMBRELLA WORD — every ENTRY POINT says "Start a Competition": the side
 * games board's start card, the trip settings row, and the create panel's
 * Build your own form (Zach, 2026-10-12, on #1604's look). Since starting
 * points (2026-10-21) the panel OPENS on "What are you playing?", the
 * starting-point picker, which also offers Just keep score (a side game, no
 * competition), so the umbrella moved to the form behind Build your own.
 * "Starting point" now names the picker's presets (`startingPoints.ts`); the
 * surfaces that open the panel are entry points. It sits above the two kinds
 * before either is picked, where "Start a Head-to-Head Cup or Tournament"
 * wrapped to two lines on a phone and repeated the options right below it. The
 * one place the code's word is copy; the guard admits it only from this file.
 */
export const COMPETITION_UMBRELLA = "Competition";

/** Help that explains both kinds (the Games tab's empty-state explainer). The
 *  entry points themselves say "Start a Competition". */
export const EITHER_CHOICE = `${COMPETITION_CHOICE_WORD.match_play} or ${COMPETITION_CHOICE_WORD.points}`;

// ── Match states ──────────────────────────────────────────────────────────────

/**
 * A match nobody leads is in one of three states, and each has ONE word (ruling
 * PR 9 #1). Six surfaces say these — the match card, two scorecards' per-hole
 * cells, the result banner, the Quick Play subtitle and the pick'em match note —
 * and used to format their own, which is how they drifted apart. The states
 * themselves (`MatchLevel`, `matchLevel()`) stay in the scoring engine,
 * `matchPlay.ts`; only their words live here.
 */
export const MATCH_LEVEL_WORD: Record<MatchLevel, string> = {
  not_started: "Not started",
  level: "AS",
  halved: "Halved",
};

/**
 * A game's or match's state as a chip or a status word. `live` and `final`
 * are the states the board and the pick'em cards show; `inReview` is a finished
 * game reopened for a correction (`corrections_open`, the badge in place of its result) —
 * NEVER "correction" for a re-credit, which is its own action below.
 */
export const GAME_STATE_WORD = {
  live: "Live",
  final: "Final",
  inReview: "In review",
} as const;

/**
 * The engine's MARGIN for a match halved through the last hole ("3&2" |
 * "2 UP" | "AS"). Unlike every other word here it is also DATA: `matchState`
 * writes it to `game_matches.margin`, so changing it would leave every stored
 * halved match on the old spelling — a data migration, not a copy change. It
 * equals `MATCH_LEVEL_WORD.level` today and is kept separate so the label can
 * change without touching stored margins.
 */
export const HALVED_MARGIN = "AS";

// ── Navigation and structure ──────────────────────────────────────────────────

/** A navigation tab's name: the bottom nav's competition tab, when the trip has
 *  no competition label of its own. A tab, not a game's state (GAME_STATE_WORD). */
export const NAV_WORD = {
  live: "Live",
} as const;

/** A bracket ROUND's name — the draw's structure, not a game's state. The rounds
 *  past these are numbered ("Round of 32"). */
export const BRACKET_ROUND_WORD = {
  final: "Final",
  semifinals: "Semi-finals",
  quarterfinals: "Quarter-finals",
} as const;

// ── Result words ──────────────────────────────────────────────────────────────

/**
 * A result as a word: a declared match from one side's point of view (the trip
 * rail's "your standing", `ownStanding.ts`), a skins hole nobody won, a Quick
 * Play team tie. Non-golf matches say Tied, not Halved — Halved is golf's word
 * (`MATCH_LEVEL_WORD.halved`) — and an undecided match is "Not decided", never a
 * blank that reads as a result.
 */
export const RESULT_WORD = {
  won: "Won",
  lost: "Lost",
  tied: "Tied",
  pending: "Not decided",
} as const;

/**
 * A stored pick'em slate result as a word. The stored value is `cancelled`
 * (`pickem_slate_games.result`); the screen says **Canceled** — US spelling,
 * Zach's call (2026-10-08). The two differ by one letter ON PURPOSE: a stored
 * value is an identifier, not copy. Renaming a value that RLS and four writers
 * compare against, to fix a spelling, is the highest-risk tier for a cosmetic
 * gain (CLAUDE.md glossary).
 *
 * Only `cancelled` lives here. `push` is worded per surface on purpose ("Push"
 * on the segment, "Pushed" on the settled line) and is not a spelling question.
 */
export const SLATE_RESULT_WORD = {
  cancelled: "Canceled",
} as const satisfies Partial<Record<SlateResult, string>>;

/** The board's subtitle for a live game whose team cells carry projection
 *  pills (`liveSubtitle`, GameRow). */
export const PROJECTED_RESULTS = "Projected results";

// ── Roles ─────────────────────────────────────────────────────────────────────

/**
 * A trip role's LABEL (badges, the news author line). Keyed on the stored role
 * values, which are spelled the same — and that is the landmine: the role
 * values are what RLS branches on (CLAUDE.md glossary, *Rights*), so only the
 * DISPLAY moves here and every comparison against the stored value stays where
 * it is. If the screen word ever changes (as Planner → Organizer once did), it
 * changes here and nowhere a policy reads.
 */
export const TRIP_ROLE_WORD = {
  Owner: "Owner",
  Organizer: "Organizer",
  Member: "Member",
} as const satisfies Record<"Owner" | "Organizer" | "Member", string>;

/** The one game-scope role (CLAUDE.md glossary: `delegate`). */
export const DELEGATE_WORD = "Delegate";

// ── Actions and tags ──────────────────────────────────────────────────────────

/**
 * Moving a finished game's credit to another team (`game_recredits`, ruling 18,
 * PR 8c). NEVER "correction", which already means reopening a finished game to
 * edit its scores, and both can show on the same board row.
 */
export const RECREDIT_WORD = {
  action: "Re-credit",
  by: "Re-credited by",
} as const;

/** A game that belongs to no competition (PR 6b): its tag and its option. */
export const SIDE_GAME_WORD = "Side game";

/** A bracket entrant who left the draw after it was built. */
export const WITHDREW_WORD = "Withdrew";

/**
 * Someone on the trip who is on no team of this cup (PR 9b; stroke and skins
 * groupings since the #1668 look). One phrase for the one state: builders,
 * groupings, their boards and the Rosters screen, which said "Unassigned
 * crew" until #1670.
 */
export const NOT_ON_A_TEAM_WORD = "Not on a team";

// ── Setup: what a game still needs ────────────────────────────────────────────

/**
 * Why a game is not ready yet (Zach's Needs-attention rulings, 2026-10-21).
 * `gameSetupReasons` (src/lib/gameReadiness.ts) decides WHICH reasons hold;
 * this decides the WORDS, in two forms:
 *
 *  - `line`: the short phrase a list shows (the board's game rows).
 *  - `blocked`: the sentence a settings page shows beside the control it
 *    blocks. A database refusal for the same reason says the same sentence.
 *
 * `too_many_places` has no entry: its words are `tooManyPlacesWords` below,
 * because they carry the counts.
 */
export const SETUP_REASON_WORD = {
  points_missing: { line: "No point value", blocked: "Set a point value before enabling scoring" },
  matches_none: { line: "No matches drawn", blocked: "Pair every match before enabling scoring" },
  matches_unpaired: {
    line: (n: number) => `${n} ${n === 1 ? "match" : "matches"} not paired`,
    blocked: "Pair every match before enabling scoring",
  },
  player_not_on_team: {
    line: "A paired player isn't on a team",
    blocked: "A paired player isn't on a team. Fix the matchups before enabling scoring.",
  },
  groups_none: { line: "No groups yet", blocked: "Add at least one group before enabling scoring" },
  bracket_field: {
    line: "Needs 2 entrants",
    blocked: "A bracket needs at least two entrants before it can go live",
  },
  slate_empty: {
    line: "No games on the slate",
    blocked: "Add at least one game to the slate before opening picks.",
  },
} as const;

// ── Needs attention: the organizer's board card ───────────────────────────────

/** The card's title (Zach's rulings, 2026-10-21). */
export const NEEDS_ATTENTION_TITLE = "Needs attention";

/** "A and B", "A, B and C": a short list read aloud. */
export function joinAnd(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "Mo and Oz aren't on a team". Three names at most, then a count. */
export function notOnATeamLine(names: readonly string[]): string {
  const shown = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} others`] : names;
  return `${joinAnd(shown)} ${names.length === 1 ? "isn't" : "aren't"} on a team`;
}

/** "Playing Day 2 Stroke — won't count": the games those people are in. */
export function wontCountLine(games: readonly string[]): string {
  const shown = games.length > 2 ? [games[0], `${games.length - 1} more`] : games;
  return `Playing ${joinAnd(shown)} — won't count`;
}

/** "Bravo has no players". */
export function emptyTeamLine(teamName: string): string {
  return `${teamName} has no players`;
}

/** "Teams are uneven: 6 v 5", in team order. */
export function unevenTeamsLine(sizes: readonly number[]): string {
  return `Teams are uneven: ${sizes.join(" v ")}`;
}

/** "3 places, but only 2 teams can finish." The one sentence for a split with
 *  more places than can be filled: settings, the finalize refusal and the board. */
export function tooManyPlacesWords(places: number, count: number, unit: { one: string; many: string }): string {
  return `${places} places, but only ${count} ${count === 1 ? unit.one : unit.many} can finish.`;
}

// ── How scoring is described ──────────────────────────────────────────────────
//
// Moved here from the screens that spelled them (2026-10-22), so the How
// scoring works card can be written from shared words and every screen that
// already says these things says them from one place. Each value is EXACTLY
// what its screen showed before the move; vocabulary.guard.test.ts pins them.

/** A point value as people read it: "8", or a fraction as a decimal with its
 *  trailing zeros dropped ("2.5", "0.5", "2.29"). With `halves`, a half is ½
 *  ("8½", "½"): Zach's half-points rule (2026-10-22, and his look on #1694) keeps
 *  the glyph for a halved match worth 1 point, so a caller passes it only on a
 *  cup that counts in halves (`cupCountsInHalves`), and only on that cup's
 *  totals, projected totals, target and match result cells. One formatter: the
 *  board and the game screens had a copy each. */
export function fmtPts(n: number, opts?: { halves?: boolean }): string {
  if (Number.isInteger(n)) return String(n);
  if (opts?.halves && Number.isInteger(n * 2)) {
    const whole = Math.floor(n);
    return whole === 0 ? "½" : `${whole}½`;
  }
  return String(Math.round(n * 100) / 100);
}

/** A place two units share: "T3" on both rows of a points cup's standings. */
export function sharedPlaceWord(rank: number): string {
  return `T${rank}`;
}

/** 1st, 2nd, 3rd, 4th. */
export function ordinalShort(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/**
 * The points hero's story and clinch watch (docs/CLINCH_AND_PODIUM.md §3).
 * These say "cup" on a points competition by Zach's exception for this feature
 * (2026-11-05): they are deliberately NOT routed through `competitionWord`.
 */
export const CLINCH_STORY_WORD = {
  separator: " · ",
  anyonesCup: "Anyone's cup",
  tiedAtTop: "Tied at the top",
  clinchWatch: "Clinch watch",
  clinchedHeadline: "Clinched the cup",
  everyPlaceSet: "Every place is set",
  /** The tied Final's line, in place of "Final · …" (v2.8). */
  itsATie: "It's a tie!",
  leadBy: (lead: string) => `Lead by ${lead}`,
  gamesLeft: (n: number) => `${n} ${n === 1 ? "game" : "games"} left`,
  winsFromTheCup: (wins: 1 | 2) => `${wins === 1 ? "One win" : "Two wins"} from the cup`,
  upForGrabs: (place: string) => `${place} is up for grabs`,
  stillAlive: (alive: number, field: number) => (alive === field ? `all ${alive} still alive` : `${alive} still alive`),
  winAnyOf: (n: number) => `Win any of the ${n} left`,
  winAnyTwoOf: (n: number) => `Win any 2 of the ${n} left`,
  aWinIn: (games: readonly string[]) => `A win in ${games.join(" or ")} clinches it`,
  leadingGame: (game: string) => `Leading ${game} · clinches if it holds`,
  clinchedTheCup: (name: string) => `${name} clinched the cup`,
  isOut: (names: string, count: number) => `${names} ${count === 1 ? "is" : "are"} out`,
  placeShared: (place: string) => `${place} shared`,
  /** A locked place's ribbon or square, read aloud (v2.10): "2nd place, locked". */
  placeLocked: (place: string) => `${place} place, locked`,
  levelJoiner: " & ",
  joinLevel: (names: readonly string[]) => names.join(" & "),
  clinchWatchFor: (place: string) => `Clinch watch · ${place}`,
  leadMark: (lead: string) => `+${lead}`,
  onChaser: (name: string) => `on ${name}`,
  allGamesIn: "All games are in",
  finishQuestion: "All games are in. Head to the winner's circle?",
  finishCup: "To the winner's circle",
  addAnotherGame: "Add another game",
  tiedShared: (place: string) => `Tied for ${place} · shared`,
  /** The tie sheet (v2.8): one tie is "Tied for 1st", several are "Ties". */
  tiedFor: (place: string) => `Tied for ${place}`,
  ties: "Ties",
  tieBody: "Played a tiebreaker? Drag to set the order.",
  useThisOrder: "Use this order",
  keepItATie: "Keep it a tie",
  /** The cup settings row that reopens the tie sheet at Final. */
  tiebreaks: "Tiebreaks",
} as const;

/** "pt" for exactly one point, "pts" otherwise. */
export function ptsWord(n: number): string {
  return n === 1 ? "pt" : "pts";
}

/** The Cup's race, as the hero says it. */
export const RACE_WORD = {
  /** "First to 14½ wins". `target` is already formatted (`fmtPts`). */
  firstTo: (target: string) => `First to ${target} wins`,
  /** "Blue wins". */
  wins: (name: string) => `${name} wins`,
  /** "Blue has clinched · 3 games remain". */
  hasClinched: (name: string, gamesRemaining: number) =>
    `${name} has clinched · ${gamesRemaining} game${gamesRemaining === 1 ? "" : "s"} remain${gamesRemaining === 1 ? "s" : ""}`,
  /** The expanded hero before any game is worth anything. */
  noPointsInPlay: "No points in play yet",
  /** The collapsed bar's shorter form of the same fact. */
  noPoints: "No points yet",
  /** A Cup that ended level (Zach, 2026-10-22): "Final · Shared". */
  shared: "Shared",
} as const;

/** Clinching, wherever it is announced. */
export const CLINCH_WORD = {
  /** The pick'em match card's state pill. */
  pill: "Clinched",
  /** The push to the whole trip: "Blue clinched". */
  pushTitle: (teamName: string) => `${teamName} clinched`,
  /** A shared 1st at Final (v2.8): "It's a tie!" / "Centurions and Spartans share Turkey Cup". */
  tiePushTitle: "It's a tie!",
  tiePushBody: (names: readonly string[], cupName: string) => `${joinAnd(names)} share ${cupName}`,
  /** Pick'em's team roll-up: "Blue has clinched — 4 still to play." */
  rollUp: (teamName: string, remaining: number) => `${teamName} has clinched — ${remaining} still to play.`,
} as const;

/** How a game's points are split across finishing places. */
export const SPLIT_WORD = {
  /** One place takes the whole value. */
  winnerTakesAll: "Winner takes all",
  /** The non-golf row's name for a split of two or more places. */
  custom: "Custom placement split",
  /** The non-golf row's name for an even pool. */
  even: "Even",
  /** The Winner takes all row's explanation. */
  winnerTakesAllHelp: "1st place takes the whole pool. Add places to split it across the field.",
} as const;

/** "5 · 3 · 2 pts": a split's values, highest place first. */
export function splitValuesLine(values: readonly number[]): string {
  return `${values.map((v) => fmtPts(v)).join(" · ")} pts`;
}

/** What a game that awards match by match (or slot by slot) is worth. */
export const PER_MATCH_WORD = {
  label: "Points per match",
  /** Rack-n-Stack's unit is a slot. */
  slotLabel: "Points per Slot",
  /** The share when some matches carry their own value. */
  custom: "Custom",
  customLine: "Custom — some matches overridden",
  /** "Even — 2 per match". `share` is already formatted. */
  evenLine: (share: string) => `Even — ${share} per match`,
  /** "Win 2 · Draw 1 each". Both already formatted. */
  winDraw: (win: string, draw: string) => `Win ${win} · Draw ${draw} each`,
  /** Rack before it has groups. */
  rackPending: "Splits across the rack’s slots once groups are set.",
} as const;

/** The How scoring works card's title (the roadmap's own name for it). */
export const HOW_SCORING_WORKS_TITLE = "How scoring works";

/** Who is competing: a tournament of individuals, or N teams. Moved from the
 *  create panel and the starting-point review, which spelled them. */
export const COMPETING_WORD = {
  individuals: "Individuals",
  teams: "Teams",
  teamCount: (n: number) => `${n} teams`,
} as const;

/** What each kind of competition is, in one sentence (the create panel) and in
 *  a few words (its settings). Keyed by `scoring_model`. */
export const COMPETITION_KIND_LINE = {
  match_play: "Two teams play matches against each other. First to the target wins.",
  points: "Everyone earns points across the games you add. Play as individuals, or split into teams.",
} as const;
export const COMPETITION_SHAPE_WORD = {
  match_play: "Head to head",
  points: "Points across the games",
} as const;

/** The non-golf formats: the name and the one line the add-game picker shows.
 *  Keyed by `games.competition_format`. The Matches line is also pick'em's
 *  description of its individual matches: the same idea. */
export const NONGOLF_FORMAT_WORD = {
  head_to_head: { label: "Simple", desc: "Choose winner/loser of game." },
  bracket: { label: "Bracket", desc: "We support single and double elimination." },
  best_of_n: { label: "Best of N", desc: "First to win the majority of games." },
  matches: { label: "Matches", desc: "Head to head matches across teams." },
} as const;

// ── Points ────────────────────────────────────────────────────────────────────

/**
 * Points are AWARDED, never paid (Zach, 2026-10-19, the #1668 look). "Pay" and
 * "payout" are money words, and this app has real money in it (expenses), so
 * points borrowing them blurs the one place where money is meant. The guard
 * fails on a pay word in copy outside the files where it means money.
 *
 * `label` heads what a game will award at finalize, `unawarded` totals the
 * places nobody can fill, and `none` is the finish confirm every format shows
 * before a game that awards nothing.
 */
/**
 * Skins are WON, or CARRIED OVER to the next hole — never paid, the same rule
 * as points (Zach, 2026-10-19). A tie on the last hole leaves a pot nobody can
 * win; every surface that says so says it this way.
 */
export const SKINS_DEAD_POT = "Nobody won the last skins.";

export const AWARD_WORD = {
  label: "Points",
  unawarded: "Not awarded",
  none: "This game awards no points.",
  /** A finished game that awarded nothing, and a game worth nothing on the
   *  How scoring works card: the short form, for a value column. */
  noPoints: "No points",
} as const;

/** "24 points in play · 8 awarded" (Zach's look on #1694). The awarded half
 *  appears only once a game has finished; before that it is null. */
export function pointsInPlayLine(inPlay: number, awarded: number | null): string {
  const head = `${fmtPts(inPlay)} ${inPlay === 1 ? "point" : "points"} in play`;
  return awarded == null ? head : `${head} · ${fmtPts(awarded)} awarded`;
}

// ── Crews ─────────────────────────────────────────────────────────────────────

/**
 * Why the database refused something about a crew, its people or who runs what, keyed by the refusal's HINT
 * (`dbRefusal.ts`). Each gives the reason, and the next step where the reader has one. `crews.api.test.ts`
 * fails when a migration raises a HINT that is neither here nor on its list of ones still to come.
 */
export const CREW_REFUSAL_WORD = {
  last_admin: "A crew needs an admin. Make someone else an admin first.",
  email_invalid: "That email doesn't look right.",
  email_in_crew: "Someone in this crew already has that email.",
  person_needs_email: "Everyone in a crew needs an email.",
  person_not_current: "They aren't in this crew now.",
  person_other_crew: "They aren't in this crew now.",
  person_not_invited: "Only someone who hasn't joined can be invited.",
  invite_not_valid: "This invite doesn't work any more. Ask for a new one.",
  invite_used: "This invite was already used.",
  invite_declined: "They said no to this invite. To ask again, remove them and add them again.",
  invite_note_long: "That note is too long. Keep it to 500 characters.",
  already_in_crew: "You're already in this crew.",
  crew_ended: "This crew is archived or deleted. Bring it back first.",
  crew_not_deleted: "Delete the crew first.",
  crew_gone: "This crew is gone for good.",
  person_not_past: "They aren't a past member now.",
  only_member: "Nobody else has joined this crew. Delete it in its settings instead.",
} as const;

/** What a game refuses once it has scores (migration 003). `game_finished` is for whoever runs the game. */
export const GAME_REFUSAL_WORD = {
  game_has_scores: "This game already has scores. Reset it first.",
  game_finished: "This game is finished. Reopen it to correct a score.",
  game_not_ready: "This game isn't set up yet.",
  glorious_played: "A hole that would count double is already played.",
  setup_changed: "Someone else just changed this game. Look again, then save.",
  scores_changed: "A score just came in. Try again.",
  person_not_in_pool: "Someone you picked has left. Take them out, then save.",
  finish_it_yourself: "You run this game now, so you can finish it.",
  game_has_crew: "This game is already in a crew.",
  person_twice: "One person can't be two players. Change one of them.",
  your_name_needed: "Enter your name.",
  scored_lately: "Someone just changed a score. You can ask once it's been 3 days.",
} as const;

/** To a player who enters a score that can't be saved. */
export const SCORE_REFUSAL_WORD = {
  finished: "This game is finished. Ask its organizer to reopen it.",
  off: "Scoring isn't on for this game yet.",
  notYours: "You can only enter scores for your own match or group.",
  gone: "That player or match isn't in this game any more.",
  notInGroup: "That player isn't in this group.",
} as const;
/** On the card above a button that couldn't save, because the session had ended (#1868). */
export const SIGNED_OUT_WORD = { says: "You\u2019re signed out. Sign in again to save this.", signIn: "Sign in" } as const;
/** On a score sheet. */
export const SHEET_WORD = {
  total: "Total",
  /** Under it, only when that's the setting. */
  lowWins: "Low wins",
  next: "Next",
  tryAgain: "Try again",
  done: "Done",
  start: "Start",
  loading: "Loading",
  saving: "Saving",
  gone: "This game isn't here, or you can't see it.",
  notLoaded: "That couldn\u2019t be loaded.",
  notSaved: "That wasn\u2019t saved. Try again.",
} as const;
const list = new Intl.ListFormat("en-US", { type: "conjunction" });
/** Who's ahead, on the Finish row, and who won, once it's finished. */
export const winWords = (names: readonly string[], total: number) => `${list.format(names)} ${names.length > 1 ? "tie" : "wins"} with ${total}`;
export const wonWords = (names: readonly string[]) => `${list.format(names)} ${names.length > 1 ? "tied" : "won"}`;

/** The same between rounds, above the keypad. More than two tied are counted, not named. */
export const leadWords = (names: readonly string[], total: number) => `${names.length > 2 ? `${names.length} players` : list.format(names)} ${names.length > 1 ? "lead" : "leads"} with ${total}`;
/** "After 3 rounds" */
export const afterWords = (rounds: number, roundWord: string) => `After ${rounds} ${roundWord.toLowerCase()}${rounds === 1 ? "" : "s"}`;
/** The action, everywhere it appears (Zach, 29 Dec). */
export const finishWord = (golf: boolean) => (golf ? "Finish round" : "Finish game");

/** What finishing asks first. */
export const FINISH_ASK_WORD = {
  ask: (game: string) => `Finish ${game}?`,
  keepPlaying: "Keep playing",
} as const;

/** Asking for a game to be finished. Without a name, whoever it was has gone. */
export const ASK_WORD = {
  quiet: (day: string) => `No scores since ${day}`,
  organizer: (name: string) => `${name} is the organizer and can finish the game.`,
  ask: (organizer?: string) => (organizer ? `Ask ${organizer} to finish the game` : "Ask to finish the game"),
  /** To everyone but the organizer. `who` is "You" to the one who asked. */
  asked: (who = "Someone", organizer?: string) => (organizer ? `${who} asked ${organizer} to finish the game` : `${who} asked to finish the game`),
  finishes: (day: string) => `If nobody does, it finishes by itself on ${day}.`,
  /** To the organizer. */
  wantsYou: (who = "Someone") => `${who} wants you to finish the game`,
  finishesUnlessYou: (day: string) => `If you don\u2019t, it finishes by itself on ${day}.`,
  you: "You",
} as const;

/** A finished game. */
export const FINISHED_WORD = {
  again: "Play again",
  correct: "Correct scores",
  open: "Scoring changes permitted",
  openHint: "Tap a score to change it.",
  save: "Save scoring changes",
  cancel: "Cancel",
  /** Everyone's changes, not only the reader's (Zach, 30 Dec). */
  undoAsk: "Undo the scoring changes?",
  undoLine: "The scores go back to how the game finished.",
  keepCorrecting: "Keep correcting",
  undo: "Undo changes",
  undoFailed: "Couldn\u2019t undo the changes. Try again.",
  justNow: "just now",
} as const;
/** "6 rounds \u00b7 high score wins \u00b7 Oct 26" */
export function resultLine({ rounds, roundWord, wins, finishedAt }: { rounds: number; roundWord: string; wins: "highest" | "lowest"; finishedAt: string | null }, now = new Date()): string {
  const word = roundWord.toLowerCase();
  return [`${rounds} ${rounds === 1 ? word : `${word}s`}`, `${wins === "highest" ? "high" : "low"} score wins`, finishedAt && whenWords(new Date(finishedAt), now)].filter(Boolean).join(" \u00b7 ");
}
/** "just now" for an hour, and then the day. */
export const whenWords = (at: Date, now = new Date()) => (now.getTime() - at.getTime() < 3_600_000 ? FINISHED_WORD.justNow : dayWords(at, now));
/** "Oct 26", and its year once that's over. */
export function dayWords(at: Date, now = new Date()): string {
  return at.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(at.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
}

/** Behind a game's gear. */
export const GEAR_WORD = {
  settings: "Settings",
  scoring: "Scoring",
  whoWins: "Who wins",
  wins: { highest: "Highest total", lowest: "Lowest total" },
  rules: "Special rules",
  optional: "(optional)",
  rulesHint: "Share anything you want",
  management: "Player management",
  players: "Players",
  playersHint: "In order around the table",
  addPlayer: "Add a player",
  startsAt: "Starts at",
  finishesOn: (day: string) => `finishes on its own ${day}`,
  gameManagement: "Game management",
  locked: "locked",
  lockedHint: "Locked while there are scores. Reset scores to change.",
  course: "Course",
  noCourse: "No course",
  format: "Format",
  oneGroup: (n: number) => (n === 1 ? "One player" : `One group of ${["two", "three", "four"][n - 2] ?? n}`),
  handicapsHint: "Set strokes per player",
  resetHintGolf: "Clears every score. The players and course stay.",
  name: "Name",
  removeFromGame: "Remove from game",
  remove: "Remove",
  danger: "Danger zone",
  reset: "Reset scores",
  resetHint: "Clears every score. The players stay.",
  resetAsk: "Reset every score?",
  resetDo: "Reset",
  delete: "Delete game",
  deleteHint: "Removes the game and everything in it. This can\u2019t be undone.",
  deleteAsk: "Delete this game?",
  deleteLine: "It comes off everyone\u2019s Home and history.",
  deleteDo: "Delete",
  cancel: "Cancel",
} as const;
/** + Add a player's button. */
export const addPlayerWords = (names: readonly string[]) => ["Add", names.length > 1 ? `${names.length} players` : names[0]].filter(Boolean).join(" ");
export const removeWords = (name: string) => ({ ask: `Remove ${name}?`, line: `${name}\u2019s scores come off the sheet.` });

/** The tabs. */
export const TAB_WORD = { label: "Main", home: "Home", crews: "Crews", you: "You", start: "Keep score", new: "New" } as const;
export const HOME_WORD = {
  current: "Current",
  quiet: "All quiet",
  keepScore: "Keep score",
  recent: "Recent",
  all: "All games",
  live: "Live",
  failed: "Your games couldn\u2019t be loaded.",
} as const;
/** The Crews tab, and a crew's page (CREW_PAGES.md). */
export const CREWS_WORD = {
  yours: (count: number) => `Your crews \u00b7 ${count}`,
  none: "No crews yet",
  /** The only ones they have are archived. */
  noneNow: "No crews right now",
  noneLine: "A crew keeps your games together. You add people by email, and they don\u2019t have to sign up.",
  newCrew: "New crew",
  failed: "Your crews couldn\u2019t be loaded.",
  /** "Mom, Dad, Kate \u00b7 played today", "28 people \u00b7 played Oct 18", and only who until they've played. */
  line: (others: readonly string[], people: number, played: Date | null, now = new Date()) =>
    [people === 1 ? "Just you" : people - 1 <= others.length ? others.join(", ") : `${people} people`, played && `played ${played.toDateString() === now.toDateString() ? "today" : dayWords(played, now)}`].filter(Boolean).join(" \u00b7 "),
  tabs: { current: "Current", stats: "Stats", history: "History" },
  /** The faces at the top, which open Members. */
  openPeople: (count: number, waiting = 0) => `Members, ${count} ${count === 1 ? "person" : "people"}${waiting ? `, ${waiting} waiting for your OK` : ""}`,
  /** The number beside a crew. */
  waiting: (count: number) => `${count} waiting for your OK`,
  quiet: "All quiet",
  quietLine: "Nobody\u2019s keeping score right now.",
  keepScore: "Keep score",
  pageFailed: "This crew couldn\u2019t be loaded.",
  /** They left, were taken out, or it was never theirs. */
  gone: "You can\u2019t see this crew.",
  goneLine: "Only the people in it can.",
  /** A crew that was deleted while they were in it. */
  deleted: (crew: string) => `${crew} was deleted.`,
  deletedLine: "Want it back? Ask an admin. They can restore it for 30 days.",
  deletedAdminLine: "You can restore it for 30 days.",
  toCrews: "Go to Crews",
  games: "Games",
  gamesCount: (count: number) => `Games \u00b7 ${count}`,
  golfCount: (rounds: number) => `Golf \u00b7 ${rounds} ${rounds === 1 ? "round" : "rounds"}`,
  since: (year: number) => `Since ${year}`,
  played: "Played",
  wins: "Wins",
  rounds: "Rounds",
  allPeople: (count: number) => `All ${count}`,
  noStats: "Finish a game with someone and it counts here.",
  which: "Whose games",
  mine: "Mine",
  all: "All",
  noHistory: "Games you finish in this crew show up here.",
  noneOfMine: "You haven\u2019t finished a game in this crew.",
  more: "Show more",
  loading: "Loading\u2026",
  /** In a person's column: they played, with no score to show, and a match's winner. */
  noScore: "\u2013",
  won: "Won",
  tied: "Tied",
  /** Who won, when they were only a name on that game. */
  guest: (name: string) => `Guest ${name}`,
} as const;
const games = (count: number) => (count ? `${count} ${count === 1 ? "game" : "games"}` : "No games yet");
const stillOn = (on: number) => (on === 1 ? "1 game is still on." : `${on} games are still on.`);
/** Behind a crew's gear, and ending one (CREW_PAGES.md, part 3). */
export const CREW_SETTINGS_WORD = {
  /** The server wasn't reached. */
  notDeleted: "Couldn't delete the crew. Try again.",
  gear: "Crew settings",
  title: "Settings",
  crew: "Crew",
  icon: "Crew icon",
  done: "Done",
  notSaved: "That wasn\u2019t saved. Try again.",
  end: "End this crew",
  endHint: "Keep its history, or delete it",
  keep: "Keep its history",
  keepLine: (on: number) => ["It moves to Archived for everyone. Any admin can bring it back.", on > 0 && `${stillOn(on)} ${on === 1 ? "It" : "They"} can be scored to the end.`].filter(Boolean).join(" "),
  delete: "Delete it",
  deleteLine: (count: number, on: number) => [count > 0 && `Deletes its ${games(count)} for everyone.`, "An admin can restore it for 30 days.", on > 0 && `${stillOn(on)} Scoring stops.`].filter(Boolean).join(" "),
  cancel: "Cancel",
  keepDo: "End the crew",
  deleteDo: "Delete the crew",
} as const;
/** Who is in a crew (CREW_PAGES.md 5b and 5h). `admin` is its only admin's name, or null when it has more than one. */
/** What can be changed on someone's sheet. */
type Changed = "name" | "role" | "email";
export const MEMBERS_WORD = {
  title: "Members",
  count: (count: number) => `Members \u00b7 ${count}`,
  admin: "Admin",
  /** All that a member sees of someone who was invited, and under their name on their sheet. */
  notJoined: "hasn\u2019t joined yet",
  invitedOn: (day: string) => `invited ${day}`,
  declinedOn: (day: string) => `declined ${day}`,
  notSent: "Not sent",
  sending: "Sending",
  pending: "pending invite",
  /** Over everyone who waits for an admin's yes, suggested or not. */
  waiting: "Waiting for your OK",
  suggestedBy: (name: string | null) => (name ? `${name} suggested` : "Suggested"),
  asked: "Asked to join with the link",
  /** They asked by the link, and are in the list already at the address they sign in with. */
  invitedAs: (name: string) => `Invited as ${name}, so that\u2019s who they\u2019ll be.`,
  dismiss: "Dismiss",
  /** For someone who asked by the link: a yes lets them in. */
  let: "Add to the crew",
  /** For someone a member suggested, who hasn't agreed to anything yet. */
  invite: "Invite",
  waitingFor: (admin: string | null) => `Waiting for ${admin ?? "an admin"}`,
  youSuggested: "You suggested",
  suggest: "Suggest someone",
  suggestFor: (crew: string) => `Suggest someone for ${crew}`,
  name: "Name",
  email: "Email",
  decides: (admin: string | null, name: string) => `${admin ?? "An admin"} decides before ${name ? `${name} is` : "they\u2019re"} emailed.`,
  sendTo: (admin: string | null) => `Send to ${admin ?? "an admin"}`,
  nameHere: "The crew calls them",
  myNameHere: "The crew calls you",
  /** After my own name, in a list of people. */
  you: "(you)",
  role: "Role",
  roles: { member: "Member", admin: "Admin" },
  roleLine: {
    member: "Plays, scores and suggests people. Organizes anything they start.",
    admin: "Also adds and removes people, and changes, archives or deletes the crew.",
    /** Admin, for someone who was only invited (D47). */
    adminLater: "They\u2019ll be an admin once they join with this email.",
  },
  save: "Save",
  /** A new email, which is then emailed. */
  saveSend: "Save and send invite",
  /** More than one thing was changed, and not all of them went through. */
  partSaved: (saved: readonly Changed[], left: readonly Changed[]) => `Their ${people.format(saved)} ${saved.length > 1 ? "were" : "was"} saved. Their ${people.format(left)} ${left.length > 1 ? "weren\u2019t" : "wasn\u2019t"}.`,
  sendInvite: "Send invite",
  sendAgain: "Send again",
  sendInvites: "Send invites",
  followUp: "Follow up",
  ready: (count: number) => (count === 1 ? "1 person is ready to invite" : `${count} people are ready to invite`),
  notYet: (count: number) => (count === 1 ? "1 person hasn\u2019t joined yet" : `${count} people haven\u2019t joined yet`),
  note: "Add a note (optional)",
  to: (picked: number, count: number) => `To \u00b7 ${picked} of ${count}`,
  sendToMany: (count: number) => `Send to ${count}`,
  onTheirWay: (count: number) => (count === 1 ? "1 invite is on its way." : `${count} invites are on their way.`),
  notEmailed: (count: number) => (count === 1 ? "1 person wasn\u2019t emailed:" : `${count} people weren\u2019t emailed:`),
  nobodyToEmail: "There\u2019s nobody to email now.",
  /** After a name is saved: their invite is being emailed, or it can't be now (Zach, 1 Jan). */
  next: (sent: boolean) => (sent ? "Their invite is on its way." : "Send them their link."),
  /** The new email was saved, and nothing came back about the invite. */
  savedNotSent: "The email was saved, but not sent. Send them their link.",
  removeFrom: "Remove from crew",
  removeAsk: (name: string, crew: string) => `Remove ${name} from ${crew}?`,
  removeLine: (name: string, crew: string) => `${name}\u2019s history will no longer include games from ${crew}.`,
  removeInvitedLine: "Any invite they have stops working.",
  remove: "Remove",
  leave: (crew: string) => `Leave ${crew}`,
  leaveAsk: (crew: string) => `Leave ${crew}?`,
  leaveLine: (crew: string) => `Your history will no longer include games from ${crew}.`,
  leaveDo: "Leave",
  onlyAdmin: "You\u2019re its only admin. Make someone else admin first.",
  choose: "Choose an admin",
  make: (name: string) => `Make ${name} admin`,
  addSomeone: "Add someone",
  addTitle: "Add to crew",
  add: "Add",
  /** An email typed for someone new, of someone who waits for a yes already. */
  waitsAlready: (name: string) => `${name} has that email, and is waiting for your OK.`,
  added: ({ name, sameName, sent }: { name: string; sameName?: boolean; sent: boolean }): string =>
    [`${name} is added.`, sameName && "Someone else has that name too.", MEMBERS_WORD.next(sent)].filter(Boolean).join(" "),
  copyTheirs: "Copy their link",
  /** Whoever opens it joins as that person. */
  onlyFor: (name: string) => `Send this link only to ${name}.`,
  copied: "Copied",
  /** The server wasn't reached. */
  noLink: "Couldn't get the link. Try again.",
  notReset: "Couldn't reset the link. Try again.",
  notRemoved: "Couldn't remove them. Try again.",
  notLeft: "Couldn't leave. Try again.",
  /** The phone wouldn't copy it, so the link itself is shown. */
  notCopied: "Your phone didn\u2019t copy it. Here\u2019s the link:",
  shareLink: "Share link",
  shareTitle: "Share a link",
  /** The phone's own menu wouldn't open. */
  notShared: "Couldn't share the link. Copy it instead.",
  copyLink: "Copy link",
  resetLink: "Reset link",
  linkLine: "Anyone with this link can ask to join. An admin will let them in.",
  resetAsk: "Reset the link?",
  resetLine: "The old one stops working.",
  reset: "Reset",
  resetDone: "The old link doesn\u2019t work any more.",
  /** Someone new has a past member's name. */
  isThis: (name: string) => `Is this the ${name} who was in the crew?`,
  yes: "Yes",
  someoneNew: "No, someone new",
  gamesWith: (count: number) => (count ? `${games(count)} with the crew` : "No finished games"),
  past: "Past members",
  pastLink: (count: number) => `Past members \u00b7 ${count}`,
  noPast: "No past members.",
  pastGames: (count: number) => (count ? games(count) : "No finished games"),
  pastLine: (count: number, year: number | null) => (count && year ? `${games(count)} \u00b7 last in ${year}` : "No finished games"),
  backTitle: (name: string) => `Invite ${name} back`,
  /** The other way round from `removeLine`. */
  backLine: (name: string, crew: string) => `${name}\u2019s history will include games from ${crew} again.`,
  backDone: (name: string) => `${name} is invited`,
  /** Said once, after a yes to someone a member suggested. */
  yesDone: (name: string, sent: boolean): string => `${name} is invited. ${MEMBERS_WORD.next(sent)}`,
  /** A yes to someone who waits, in a crew with past members. */
  letTitle: (name: string, crew: string) => `Add ${name} to ${crew}`,
  inviteTitle: (name: string, crew: string) => `Invite ${name} to ${crew}`,
  wasIn: (name: string) => `Is ${name} someone who was in the crew?`,
} as const;
/** Archived crews, and an archived crew's page. */
export const ARCHIVED_CREWS_WORD = {
  title: "Archived crews",
  /** The link to it, under Your crews. */
  link: (count: number) => `Archived crews \u00b7 ${count}`,
  archived: (count: number) => `Archived \u00b7 ${count}`,
  deleted: (count: number) => `Deleted \u00b7 ${count}`,
  none: "No archived crews.",
  failed: "Your archived crews couldn\u2019t be loaded.",
  on: (day: string) => `Archived ${day}`,
  line: (day: string, count: number) => `Archived ${day} \u00b7 ${games(count)}`,
  deletedLine: (day: string, until: string) => `Deleted ${day} \u00b7 restore until ${until}`,
  readOnly: "Read only",
  bringBack: "Bring it back",
  delete: "Delete crew",
  deleteAsk: (crew: string) => `Delete ${crew}?`,
  restore: "Restore",
  restored: (crew: string) => `${crew} is restored`,
  deleteNow: "Delete everything now",
  deleteNowAsk: (crew: string) => `Delete ${crew} for good?`,
  deleteNowLine: "Its games go for everyone. This can\u2019t be undone.",
  deleteNowDo: "Delete for good",
} as const;
/** As the crew screens are drawn: "Mom, Dad and Kate". */
const people = new Intl.ListFormat("en-GB", { type: "conjunction" });
/** A game with no crew, and the crew it could be in (GAME_LOOP.md section 5b). */
export const GAME_CREW_WORD = {
  /** The dashed dot in a game's bar. */
  dot: "No crew. Put this game in one",
  addAsk: (crew: string) => `Add it to ${crew}?`,
  addLine: (names: readonly string[]) => (names.length === 1 ? `${names[0]} is in that crew.` : `${people.format(names)} are ${names.length === 2 ? "both" : "all"} in that crew.`),
  add: "Add it",
  /** Said once, after the game is in the crew. */
  added: (crew: string) => `Added to ${crew}`,
  makeAsk: (names: readonly string[]) => `Make a crew with ${few(names)}?`,
  makeLine: "It keeps your games together. You add their email, and they don't have to sign up.",
  make: "Make a crew",
  notNow: "Not now",
  which: "Which crew?",
  /** The same list for a game that's already there. */
  addTitle: "Add this game to a crew",
  yourCrews: "Your crews",
  /** One of the choices before a game is started: in no crew. */
  none: "No crew",
  /** On Who's playing, and behind the crew's dot on a game. Null: in no crew. */
  sees: (crew: string | null) => (crew ? `Everyone in ${crew} can see this game.` : "Only you can see this game."),
  goTo: (crew: string) => `Go to ${crew}`,
  /** Everyone but one is in the crew. */
  staysGuest: (name: string) => `${name} stays a guest.`,
  makeInstead: "Make a new crew instead",
  newCrew: "New crew",
  /** Under a crew that has everyone in the game, or some of them. */
  allIn: (names: readonly string[]) => (names.length === 1 ? `${names[0]} is in it` : `${few(names)} are ${names.length === 2 ? "both" : "all"} in it`),
  notIn: (names: readonly string[]) => (names.length === 1 ? `${names[0]} isn\u2019t in it` : `${few(names)} aren\u2019t in it`),
  /** Under a crew when nobody else is in the game. */
  people: (some: readonly string[], count: number) => (count === 1 ? "Just you" : count - 1 <= some.length ? some.join(", ") : `${count} people`),
  players: "Players",
  playersHint: (crew: string) => `Pick who they are in ${crew}, or leave them as a guest.`,
  whoIs: (name: string) => `Who is ${name}?`,
  /** Only a word on screen, for a name typed on one game (D37, D46). Nothing is stored as a guest. */
  guest: "Guest",
  guestLine: (crew: string) => `Not in ${crew}. Just playing this game.`,
  addTo: (crew: string) => `Add to ${crew}`,
  forGood: "A game stays in its crew.",
} as const;
/** "Mom, Dad and Kate", and past four "Mom, Dad, Kate and 3 more". */
const few = (names: readonly string[]) => people.format(names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names);

/** A new crew, made from a game. */
export interface EmailSays {
  has: "account" | "none" | "unknown";
  /** An invite to it would be emailed from here. */
  sends: boolean;
}
/** Under an email being typed: whether it has an account, and what happens when it's saved (CREW_PAGES.md 5a and 5h, 13). */
export const emailCheckWords = ({ has, sends }: EmailSays) =>
  [
    { account: "Already on Put Me Down For.", none: "No account yet.", unknown: null }[has],
    !sends ? "You can send them their link." : has === "account" ? "We\u2019ll ask them to join." : "We\u2019ll email them an invite.",
  ].filter(Boolean).join(" ");

export const NEW_CREW_WORD = {
  title: "New crew",
  name: "Name",
  namePlaceholder: "Crew name",
  color: "Color",
  icon: "Icon",
  defaultIcon: "Default",
  iconGroups: { play: "Play", winning: "Winning", together: "Together", outdoors: "Outdoors" },
  people: "People",
  hint: "Only people with an email join the crew. Tap a name to add one.",
  addSomeone: "Add someone",
  goesIn: (game: string) => `${game} goes in this crew.`,
  make: "Make the crew",
  nameOn: (game: string) => `Guest on ${game}`,
  nameHere: "Name",
  email: "Email",
  role: "Role",
  roles: { member: "Member", admin: "Admin" },
  save: "Save",
  remove: "Remove from crew",
  /** Over Make the crew: who gets an email when it's tapped, and who can't. */
  willEmail: (names: readonly string[]) => `${few(names)} will be emailed an invite.`,
  wontEmail: (names: readonly string[]) => `You can send ${few(names)} their link.`,
  twice: "Someone in this crew already has that email.",
  /** What a new crew is called until it's named: "Scrabble night", "Saturday golf". */
  nightOf: (game: string) => `${game} night`,
  gameNight: "Game night",
  golfOn: (at: Date) => `${at.toLocaleDateString("en-US", { weekday: "long" })} golf`,
} as const;

/** "Zach and Mom won 3&2", "Mom and Dad tied". */
export const whoWonWords = ({ winners, tied, margin }: { winners: readonly string[]; tied: boolean; margin: string | null }) =>
  `${list.format(winners)} ${tied ? "tied" : "won"}${margin && !tied ? ` ${margin.replace("UP", "up")}` : ""}`;
/** Your games: who won, and where. "Zach and Mom won 3&2 \u00b7 Test Crew", "Mom and Dad tied \u00b7 No crew". */
export const YOUR_GAMES_WORD = {
  title: "Your games",
  hint: "Every game you\u2019ve finished",
  filter: "Which games",
  all: "All",
  noCrew: "No crew",
  empty: "Games you finish show up here.",
  more: "Show more",
  loading: "Loading\u2026",
  line: ({ winners, tied, margin, crew, correctionsOpen }: { winners: readonly string[]; tied: boolean; margin: string | null; crew: { name: string } | null; correctionsOpen: boolean }) =>
    [winners.length > 0 && !correctionsOpen && whoWonWords({ winners, tied, margin }), crew?.name ?? "No crew"].filter(Boolean).join(" \u00b7 "),
  /** "December", and its year once that's over. */
  month: (at: Date, now = new Date()) => at.toLocaleDateString("en-US", { month: "long", ...(at.getFullYear() !== now.getFullYear() && { year: "numeric" }) }),
} as const;
export const YOU_WORD = { signOut: "Sign out", unsavedLine: "They\u2019re saved when you sign in again on this phone and open the game." } as const;
/**
 * On a live game's card: "Mom 54 \u00b7 Dad 30 \u00b7 3 more", with everyone playing in one or the other. Golf's ends in how
 * far they are, "Brandon +3 \u00b7 Zach +5 \u00b7 2 more \u00b7 thru 7", and that always stays (Zach, 27 Dec).
 */
export const standingsWords = (shown: readonly { name: string; score: string }[], of: number, last: string | null = null) =>
  [...shown.map((s) => [s.name, s.score].filter(Boolean).join(" ")), ...(of > shown.length ? [`${of - shown.length} more`] : []), ...(last ? [last] : [])].join(" \u00b7 ");
export const GOLF_LINE_WORD = {
  /** How many holes, not which one: a round that starts on 10 is "thru 9" after 18. */
  thru: (holes: number) => `thru ${holes}`,
  up: (holes: number, thru: number) => `${holes} up thru ${thru}`,
  level: (thru: number) => `All square thru ${thru}`,
  won: (margin: string) => `won ${margin.replace("UP", "up")}`,
  skins: (count: number) => `${count} ${count === 1 ? "skin" : "skins"}`,
  worth: (hole: number, skins: number) => `hole ${hole} worth ${skins}`,
} as const;
/** What the hole on screen is worth in skins, and why it's more than one. */
export const skinsWords = {
  worth: (hole: number, skins: number) => `Hole ${hole} is worth ${skins} ${skins === 1 ? "skin" : "skins"}`,
  carried: (holes: readonly number[], skins: number) => (holes.length === 1 ? `Hole ${holes[0]} was tied, so its ${skins === 1 ? "skin" : "skins"} carried over.` : `Holes ${list.format(holes.map(String))} were tied, so their skins carried over.`),
  lastTied: (hole: number) => `Hole ${hole} was tied`,
  nobody: (skins: number) => `Nobody wins its ${skins} ${skins === 1 ? "skin" : "skins"}.`,
  dead: (hole: number, skins: number) => `Hole ${hole} was tied, so nobody won its ${skins} ${skins === 1 ? "skin" : "skins"}.`,
} as const;
/** Under who won a finished round: "Match play \u00b7 Pine Ridge \u00b7 Dec 28". */
export const golfResultLine = ({ what, course, finishedAt }: { what: string; course: string | null; finishedAt: string | null }, now = new Date()) =>
  [what, course, finishedAt && whenWords(new Date(finishedAt), now)].filter(Boolean).join(" \u00b7 ");
export const nameList = (names: readonly string[]) => names.join(", ");

/** Before there's an account (GAME_LOOP.md section 5b). */
export const FIRST_OPEN_WORD = {
  lead: "Put me down for",
  /** What the logo's blank says. */
  blank: "game night",
  tagline: "Same crew. Every game. Anywhere.",
  keepScore: "Keep score",
  /** With a sheet already on this phone. */
  keepScoring: "Keep scoring",
  signIn: "Sign up or sign in",
  privacy: "Privacy",
  terms: "Terms",
} as const;
/** What an invite's link opens. */
export const INVITE_PAGE_WORD = {
  joining: (crew: string) => `joining ${crew}`,
  invited: (by: string | null) => (by ? `${by} invited you` : "You\u2019re invited"),
  signIn: "Sign up or sign in to join.",
  joinAs: (name: string) => `You\u2019ll join as ${name}.`,
  join: "Join",
  areYou: (name: string) => `Are you ${name}?`,
  sentTo: (name: string, hidden: string, me: string) => `This invite was sent to ${name} at ${hidden}. You\u2019re signed in as ${me}.`,
  notYou: (name: string) => `Not ${name}? Ask for an invite of your own.`,
  yes: (name: string) => `Yes, I\u2019m ${name}`,
  signInAs: (hidden: string) => `Sign in as ${hidden}`,
  alreadyIn: (crew: string) => `You\u2019re already in ${crew}`,
  inAs: (name: string, me: string) => `This invite is for ${name}, and you\u2019re in the crew as ${me}.`,
  goTo: (crew: string) => `Go to ${crew}`,
  used: "This invite has already been used",
  usedLine: (crew: string) => `Someone has already joined ${crew} with this link. If that wasn\u2019t you, ask whoever invited you for a new one.`,
  dead: "This invite doesn\u2019t work any more",
  deadLine: "Ask whoever invited you for a new one.",
  /** The crew's own link. */
  ask: "Ask to join",
  askLine: "Anyone with this link can ask to join. An admin will see your name and email before letting you in.",
  askSignIn: "Sign up or sign in first.",
  asked: "Asked to join",
  askedLine: "The crew will be in your Crews once an admin lets you in.",
} as const;
/** The invites waiting on Crews, and the card over a crew just joined. */
export const INVITED_WORD = {
  count: (count: number) => `Invited \u00b7 ${count}`,
  join: "Join",
  dismiss: "Dismiss",
  dismissAsk: (crew: string) => `Dismiss the invite to ${crew}?`,
  dismissLine: (by: string | null) => `To join later, ask ${by ?? "the crew"} for a new one.`,
  /** It was corrected, removed or used before the tap. */
  over: "That invite doesn\u2019t work any more.",
  /** The dot on the Crews tab. */
  dot: "You have an invite",
  welcome: (crew: string) => `Welcome to ${crew}`,
  played: (count: number) => (count === 1 ? "game played" : "games played"),
  on: "on right now",
  week: "this week",
  go: "Let\u2019s go",
} as const;
/** The page an invite's Unsubscribe link opens. */
export const STOP_WORD = {
  ask: "Unsubscribe from crew invites?",
  askLine: "You won\u2019t get invites from any crew, and you\u2019ll be taken out of the ones that invited you. Crews you\u2019ve joined don\u2019t change.",
  stop: "Unsubscribe",
  stopped: "You\u2019re unsubscribed",
  stoppedLine: "You won\u2019t get any more crew invites.",
  allow: "Allow invites again",
  allowed: "You can be invited again",
  allowedLine: "To get back in a crew, ask whoever invited you to send a new invite.",
  bad: "This link isn\u2019t complete",
  badLine: "Open it again from the email we sent you.",
} as const;
export const FREE_SHEET_WORD = {
  upTo: "Up to 4.",
  start: "Start",
  signUp: "Sign up",
  toSave: "to save this game.",
  startOver: "Start over",
  startOverAsk: "Start over?",
  startOverLine: "This sheet\u2019s names and scores will be deleted.",
} as const;
/** Supabase refuses a shorter one, so its setting changes with this (`DOMAIN_AND_EMAIL.md`). */
export const PASSWORD_LENGTH = 6;
export const SIGN_IN_WORD = {
  title: "Sign up or sign in",
  save: "Save this game",
  saveLine: "Sign up or sign in, and it\u2019s yours to keep.",
  google: "Continue with Google",
  or: "or",
  email: "Email",
  emailExample: "you@example.com",
  emailCode: "Email me a code",
  usePassword: "Use a password",
  useCode: "Email me a code instead",
  password: "Password",
  signIn: "Sign in",
  createAccount: "Create an account",
  createLine: `At least ${PASSWORD_LENGTH} characters. We\u2019ll email a code to check the address.`,
  haveAccount: "I have an account",
  forgot: "Forgot your password?",
  forgotTitle: "Reset your password",
  forgotLine: "We\u2019ll email you a link.",
  sendLink: "Email me a link",
  linkSent: (email: string) => `If ${email} has an account, a link is on its way. Open it on this device.`,
  checkEmail: "Check your email",
  codeSent: (email: string) => `We sent a 6-digit code to ${email}.`,
  code: "6-digit code",
  newCode: "Send a new code",
  newCodeSent: "We sent a new code. Only the newest one works.",
  noCodes: "No more codes right now",
  newPassword: "New password",
  newPasswordLine: `At least ${PASSWORD_LENGTH} characters.`,
  savePassword: "Save the password",
} as const;
/** What went wrong signing in, and what to do about it. */
export const SIGN_IN_PROBLEM = {
  wrongCode: "That code is wrong or too old. Check it, or send a new one.",
  noMoreCodes: "We\u2019ve sent all the emails we can for now. Use Google or a password, or try again in an hour.",
  tooManyTries: "Too many tries. Wait 5 minutes, then try again.",
  closed: "New accounts aren\u2019t open yet. If you already have one, use the email it\u2019s under.",
  cantEmail: "We can\u2019t email that address yet. Use Google or a password.",
  badEmail: "Check the email address.",
  wrongPassword: "Wrong email or password.",
  weakPassword: `Pick a longer password, at least ${PASSWORD_LENGTH} characters.`,
  leakedPassword: "That password has turned up in a data leak, so it isn\u2019t safe. Pick a different one.",
  samePassword: "That\u2019s your password now. Pick a new one.",
  hasAccount: "That email already has an account. Sign in, or get a code.",
  notConfirmed: "That email hasn\u2019t been checked yet. Get a code to finish.",
  linkExpired: "That link is too old or was already used. Ask for a new one.",
  google: "Google didn\u2019t sign you in. Try again, or use your email.",
  failed: "That didn\u2019t work. Check your connection and try again.",
} as const;
export const waitWords = (seconds: number) => `You just asked for one. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
/** Right after signing in. */
export const WELCOME_WORD = {
  title: "Welcome",
  which: "Which one is you?",
  notPlaying: "I\u2019m not playing",
  save: "Save the game",
  /** Said once, as the sheet opens as their game. */
  saved: "Saved to your games",
  name: "What\u2019s your name?",
  nameLine: "It\u2019s what your crews and games will show.",
  goOn: "Continue",
  failed: "The game wasn\u2019t saved. It\u2019s still on this phone.",
  refused: "This game can\u2019t be saved to your account.",
  notNow: "Not now",
  remove: "Delete it from this phone",
  dontSave: "Don\u2019t save it",
  dontSaveAsk: "Don\u2019t save it?",
} as const;

/** + Start. "Put me down for" and its blank are the brand's line. */
export const START_WORD = {
  cancel: "Cancel",
  lead: "Put me down for",
  answer: "a game",
  what: "What are you playing?",
  whichCrew: "Which crew?",
  noCrew: "No crew",
  tapToName: "Tap to name it",
  gameName: "Game name",
} as const;
/** Picking who plays, at game time. */
export const PLAYERS_WORD = {
  who: "Who\u2019s playing",
  crewMembers: "Crew members",
  crewHint: "Pick who is going to play.",
  addNames: "Add names",
  namesHint: "If you need more names for the scoresheet, add them here and invite them to sign up later.",
  everyoneHint: "Add everyone who\u2019s playing.",
  add: "Add",
  addAName: "Add a name",
  name: "Name",
  cancel: "Cancel",
  hold: "Tap and hold a name to move it.",
} as const;
/** Who's playing's one button: what's missing, or how many are in. */
export const startWords = (picked: number, least: number) =>
  picked >= least ? `Start \u00b7 ${picked} playing` : `Pick at least ${least - picked === 1 ? "one" : least - picked}${picked ? " more" : ""}`;

/** Golf, from + Start to the scorecard. */
export const GOLF_WORD = {
  name: "Golf",
  about: "Stroke play, match play or skins.",
  how: "How to score",
  upTo: "Up to 4 players",
  ways: "Ways to score",
  strokePlay: "Stroke play",
  strokePlayAbout: "Lowest total wins.",
  matchPlay: "Match play",
  matchPlayAbout: "Head to head. Win the most holes.",
  skins: "Skins",
  skinsAbout: "Win a hole outright to take its skin. Ties carry over.",
  options: "Round options",
  scoring: "Scoring",
  traditional: "Traditional",
  stableford: "Stableford",
  handicaps: "Handicaps",
  noHandicaps: "None",
  sides: "Sides",
  versus: "vs",
  partner: (name: string) => `${name}\u2019s partner:`,
  byOutcome: "Who won the hole",
  byScore: "Enter scores",
  handicap: "Handicap",
  even: "Even",
  extras: "Extras",
  double: "Last holes count double",
  doubleMatch: "Every hole at the end is worth two, so a match can swing late.",
  doubleSkins: "Every hole at the end is worth two skins.",
  howManyDouble: "How many holes",
  startOnTen: "Start on hole 10",
  whoWon: (hole: string) => `Who won hole ${hole}?`,
  tied: "Tied",
  /** Once the last score is in. */
  thatIs: (holes: number) => `That\u2019s ${holes}`,
  thatIsTheMatch: "That\u2019s the match",
  changeWinner: "Tap who won to change it.",
  final: "Final",
  won: "Won",
  up: (holes: number) => `${holes} up`,
  noLead: "\u2013",
  lead: "Lead",
  worthDouble: "Worth double",
  holes: (n: number) => (n === 1 ? "1 hole" : `${n} holes`),
  wonMatch: (names: readonly string[]) => `${list.format(names)} won`,
  tiedMatch: (a: readonly string[], b: readonly string[]) => `${list.format(a)} tied ${list.format(b)}`,
  playing: (n: number) => `${n} playing`,
  next: "Next",
  start: "Start the round",
  hole: (label: string) => `Hole ${label}`,
  nextHole: "Next hole",
  lastHole: "Previous hole",
  scorecard: "Scorecard",
  /** On the hole on screen, from their handicap. */
  getsAStroke: "gets a stroke",
  cardHole: "Hole",
  yards: "Yards",
  par: "Par",
  index: "Index",
  out: "Out",
  in: "In",
  net: "Net",
  points: "Points",
  marks: { eagle: "Eagle", birdie: "Birdie", par: "Par", bogey: "Bogey", double: "Double+" },
} as const;
/** Under a hole's number. Yards and an index only where the course has them. */
export const holeWords = ({ par, yardage, strokeIndex }: { par?: number; yardage?: number | null; strokeIndex?: number }) =>
  par === undefined ? undefined : [`Par ${par}`, ...(yardage == null ? [] : [`${yardage} yds`]), ...(strokeIndex === undefined ? [] : [`Hdcp ${strokeIndex}`])].join(" \u00b7 ");
export const GOLF_PLAYERS_WORD = {
  crewHint: "Pick up to 4.",
  namesHint: "If you need more names for the scorecard, add them here and invite them to sign up later.",
  everyoneHint: "Add up to 4.",
} as const;
/** How many may play each way: what the hint and the button say. `most` is always 4. */
export const golfersHint = (format: string) => (format === "gtt_match_play" ? "Pick 2 or 4." : format === "gtt_skins" ? "Pick 2 to 4." : GOLF_PLAYERS_WORD.crewHint);
export const COURSE_WORD = {
  title: "Course",
  pick: "Pick a course",
  pickHint: "For par, handicaps and Stableford.",
  /** The box, with no saved courses to look through, and with some. */
  search: "Search for a course",
  searchSaved: "Search your courses",
  searchAll: "Search all courses",
  searchAllToo: "Don\u2019t see it? Search all courses",
  searching: "Searching all courses\u2026",
  change: "Change",
  without: "Or play without one:",
  playWithout: "Play without a course",
  holes: (n: number) => `${n} holes`,
  /** "Blue tees \u00b7 18 holes \u00b7 par 72" */
  about: (tee: string | null, holes: number, par: number) => [...(tee ? [`${tee} tees`] : []), `${holes} holes`, `par ${par}`].join(" \u00b7 "),
  failed: "That course didn\u2019t load. Pick it again.",
  badIndex: "That course\u2019s hole handicaps aren\u2019t right. Fix them in the course, or pick another.",
} as const;

/** The keyboard's keys, beside the keypad on a wide screen. */
export const SHEET_KEYS_WORD = [
  ["0\u20139", "type a score"],
  ["+ \u2212", "add or take away a piece"],
  ["Enter", "Next"],
  ["\u2190 \u2191 \u2193 \u2192", "pick a score"],
  ["Esc", "back out"],
] as const;
/** Scores still on this phone after it stopped trying by itself. */
export const unsavedWords = (n: number) => (n === 1 ? "1 score not saved" : `${n} scores not saved`);
/** What someone entered that a game finished without. Three are named, and more are counted. `manage`: they can put it right. */
export const tooLateWords = Object.assign(
  (what: readonly string[], manage: boolean) =>
    `${what.length > 3 ? `${what.length} scores` : list.format(what)} ${what.length > 1 ? "weren't" : "wasn't"} saved. ${manage ? `Tap ${FINISHED_WORD.correct} to change ${what.length > 1 ? "them" : "it"}.` : "This game is finished."}`,
  {
    /** Null: the score was cleared. */
    score: (whose: string, value: string | null) => `${whose}'s ${value ?? "cleared score"}`,
    winner: (unit: string) => `${unit}'s winner`,
  },
);

/** Someone's newer score took the place of one this person entered. */
export const NEWER_WORD = {
  title: (by: string | null, whose: string, now: string | null): string =>
    now === null ? (by ? `${by} cleared ${whose}'s score` : `${whose}'s score was cleared`) : by ? `${by} changed ${whose}'s score to ${now}` : `${whose}'s score changed to ${now}`,
  /** A hole that has a winner and no score. */
  hole: (by: string | null, unit: string, now: string | null): string => {
    const it = by ? `${unit[0].toLowerCase()}${unit.slice(1)}` : unit;
    return now === null ? (by ? `${by} cleared ${it}` : `${it} was cleared`) : by ? `${by} changed ${it} to ${now}` : `${it} changed to ${now}`;
  },
  was: (unit: string, was: string) => `${unit}. It was ${was}.`,
  use: (was: string) => `Use ${was}`,
  keep: (now: string | null) => (now === null ? "Leave empty" : `Keep ${now}`),
  place: (n: number, of: number) => `${n} of ${of}`,
} as const;

/** Finishing a game that has nothing to record. */
export const FINISH_REFUSAL_WORD = {
  noRound: "There's no hole everyone has played yet.",
  noMatch: "No match has been played yet.",
  noHoles: "No holes have been played yet.",
  noOrder: "Put the players in order first.",
  noScores: "Nobody has a score yet.",
  cup: "A competition's games can't be finished here yet.",
} as const;

/** The last organizer of a trip or competition, stepping down or leaving (D47). `name` is the trip's or cup's. */
export const lastOrganizerWords = (name: string) => `${name} needs an organizer. Make someone else one first.`;

/** An inviter's note with a web link in it. `link` is the bit that reads as one: it may be a missing space. */
export const inviteNoteLinkWords = (link: string) => `Your note can't have a web link. Take out "${link}", or add a space after its period.`;

/** Before the date on the line that tells two people with one name apart: "added Dec 26". */
export const PERSON_DATE_WORD = { added: "added", invited: "invited", suggested: "suggested" } as const;

/** What an admin is told about each person they asked to invite by email. */
export const INVITE_SEND_WORD = {
  queued: "Sending",
  sent_today: "This address had an invite in the last day. Try again tomorrow.",
  daily_limit: "You've sent 50 invites in the last day. Try again tomorrow.",
  not_invited: CREW_REFUSAL_WORD.person_not_invited,
  held: "Invite emails aren't on yet. Send them their link instead.",
  address_limit: "They've had a few invites today. Try again tomorrow.",
  declined: CREW_REFUSAL_WORD.invite_declined,
  /** They said "don't email me again", and are out of the crew now. */
  stopped: "This email can't be invited.",
} as const;
export type InviteSendResult = keyof typeof INVITE_SEND_WORD;
/** `sent_today` for someone whose row says "Not sent": that we sent one would contradict it (Zach, 1 Jan). */
export const TRIED_TODAY_WORD = "We tried this address today. Fix the email, or try again tomorrow.";
/** Saving an address that said "don't email me again". Named when there was more than one to save. */
export const stoppedEmailWords = (emails: string[]) =>
  emails.length === 0 ? INVITE_SEND_WORD.stopped : `${listOfNames.format(emails)} can't be invited. Take ${emails.length === 1 ? "it" : "them"} out, then try again.`;
export const INVITES_NOT_HERE_WORD = "Invites can't be emailed from this preview. Use the live app.";

const listOfNames = new Intl.ListFormat("en-US", { type: "conjunction" });

/** A crew's only admin, deleting their account (D16). */
export const needsAdminWords = (crews: string[]) =>
  `${listOfNames.format(crews)} ${crews.length === 1 ? "needs" : "need"} another admin. Make someone else an admin first.`;

/** Deleting your account: what goes, and what stays (D20, D46, D50). */
export const DELETE_ACCOUNT_WORD = {
  confirm: "This deletes your login. Your name and scores stay in your crews' games. It can't be undone.",
  crewsGo: (crews: string[]) =>
    `${listOfNames.format(crews)} ${crews.length === 1 ? "is" : "are"} deleted too, with ${crews.length === 1 ? "its" : "their"} games, because nobody else has joined ${crews.length === 1 ? "it" : "them"}.`,
  gamesGo: (n: number) => `${n === 1 ? "1 game" : `${n} games`} you played outside a crew ${n === 1 ? "is" : "are"} deleted too.`,
  notHere: "Accounts can't be deleted on this preview. Use the live app.",
  failed: "Your account wasn't deleted. Try again.",
} as const;

/** Making someone an organizer of a trip or competition they aren't on. */
export const NOT_ON_IT_WORD = "Add them to it before making them an organizer.";

/** No right to do it, and nothing there: one sentence, so it doesn't say which. */
export const NO_ACCESS_WORD = "You can't do that here.";
