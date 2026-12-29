import type { GameArt } from "@/lib/gameArt";

/**
 * The score sheet games, each a set of properties (D51). `docs/design/GAME_PROPERTIES.md` says what each one means.
 *
 * A definition is data, and adding a game is adding one here. Nothing outside this file names a game: the code
 * reads its properties (`names.guard.test.ts` checks).
 */

/** Which panel takes a round. A new one needs a panel in `ENTRY_PANELS` and its points in `result.ts`. */
export const ENTRY_PATTERNS = ["count_up"] as const;
export type EntryPattern = (typeof ENTRY_PATTERNS)[number];

export interface SheetRules {
  /** `most: null` is no limit. */
  players: { least: number; most: number | null };
  sides: "each" | "partners" | "either";
  entry: EntryPattern;
  roundWord: "Round" | "Hand" | "Turn" | "End";
  negatives: boolean;
  /** Scores come in multiples of it. */
  step: number;
  startsAt: number;
  counts: "up" | "down";
  /** `called`: someone says so. */
  endsWhen: "called" | "total" | "rounds";
  /** That total, or that many rounds. Null when it's called. */
  endsAt: number | null;
  /** What still happens once someone reaches the total. */
  endsHow: "finish_round" | "at_once" | "one_more_turn";
  /** `exact`: a round that would go past the total doesn't count. */
  landing: "reach" | "exact";
  wins: "highest" | "lowest";
  winBy: number;
  ties: "shared" | "play_on";
}

export interface SheetDefinition {
  /** Stored in `games.sheet`, so never renamed. */
  id: string;
  name: string;
  /** Its line on + Start. */
  about: string;
  /** One line of rules, for How to score. */
  rule: string | null;
  art: GameArt;
  /** Only what differs from `DEFAULT_RULES`. */
  rules: Partial<SheetRules>;
  /** What the table may change, and the choices. The gear draws its controls from this. */
  mayChange: { [K in keyof SheetRules]?: readonly SheetRules[K][] };
}

export const DEFAULT_RULES: SheetRules = {
  players: { least: 1, most: null },
  sides: "each",
  entry: "count_up",
  roundWord: "Round",
  negatives: true,
  step: 1,
  startsAt: 0,
  counts: "up",
  endsWhen: "called",
  endsAt: null,
  endsHow: "finish_round",
  landing: "reach",
  wins: "highest",
  winBy: 1,
  ties: "shared",
};

export const SHEETS: readonly SheetDefinition[] = [
  {
    id: "blank_sheet",
    name: "Score sheet",
    about: "Any game. Names on top, rounds down.",
    rule: null,
    art: { glyph: "any-game", tint: "blue" },
    rules: {},
    mayChange: { wins: ["highest", "lowest"] },
  },
];

/** What someone signed out can play (GAME_LOOP.md section 5b). */
export const FREE_SHEET = SHEETS[0];

/** What `games.game_type_id` holds for every sheet. */
export const SHEET_GAME_TYPE = "gtt_generic_card";

/** Undefined for a sheet this version of the app doesn't have. */
export const sheetById = (id: string | null | undefined): SheetDefinition | undefined => SHEETS.find((s) => s.id === id);

/** The whole set of rules a new game starts with, and keeps. */
export const rulesFor = (sheet: Pick<SheetDefinition, "rules">): SheetRules => ({ ...DEFAULT_RULES, ...sheet.rules });

/** A game's own copy (`games.config.rules`). A property added since it started has its default. */
export const rulesOf = (config: Record<string, unknown>): SheetRules => ({ ...DEFAULT_RULES, ...(config.rules as Partial<SheetRules> | undefined) });
