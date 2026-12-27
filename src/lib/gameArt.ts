import type { GlyphName } from "@/components/parts/glyphPaths";
import { GAME_TYPE_IDS, type GameCategory, type GameTypeId } from "@/lib/gameTypes";
import { sheetById } from "@/lib/sheets/library";
import type { TeamColorName } from "@/lib/storedNames";
import { GOLF_WORD } from "@/lib/vocabulary";
import { isStrokePlay } from "@/lib/golf";

/** How a game is pictured: its drawn glyph, and the team tint its tile takes (BRAND_TOKENS.md section 6). */
export interface GameArt {
  glyph: GlyphName;
  tint: TeamColorName;
}

/** Every type the app has, so a new one with no glyph doesn't compile. */
const GAME_ART: Record<GameTypeId, GameArt> = {
  gtt_stroke_play: { glyph: "stroke-play", tint: "green" },
  gtt_scramble: { glyph: "scramble", tint: "green" },
  gtt_skins: { glyph: "skins", tint: "green" },
  gtt_match_play: { glyph: "match-play", tint: "green" },
  gtt_rack_n_stack: { glyph: "rack-n-stack", tint: "green" },
  gtt_generic_card: { glyph: "card-game", tint: "red" },
  gtt_generic_yard: { glyph: "yard-game", tint: "orange" },
  gtt_generic_bar: { glyph: "bar-game", tint: "yellow" },
  gtt_pickem: { glyph: "pickem", tint: "purple" },
  gtt_manual: { glyph: "any-game", tint: "blue" },
};

const isGameTypeId = (id: string | null | undefined): id is GameTypeId => (GAME_TYPE_IDS as readonly string[]).includes(id ?? "");

/** A game type's picture. One the app doesn't know gets the dice. */
export const gameArt = (gameTypeId: string | null | undefined): GameArt => GAME_ART[isGameTypeId(gameTypeId) ? gameTypeId : "gtt_manual"];

/** A game's own picture: its sheet's, or its type's for golf. */
export const artOf = (game: { sheet: string | null; gameTypeId: string | null }): GameArt => (game.sheet && sheetById(game.sheet)?.art) || gameArt(game.sheet ? null : game.gameTypeId);

/** What a game is called: its own name, or its sheet's, or golf's. "" for a kind with neither. */
export const titleOf = (game: { name: string | null; sheet: string | null; gameTypeId: string | null }): string =>
  game.name ?? sheetById(game.sheet)?.name ?? (isStrokePlay(game) ? GOLF_WORD.name : "");

/** A category's picture, for the tabs that pick one: golf shows stroke play, and Other the dice. */
export const CATEGORY_ART: Record<GameCategory, GameArt> = {
  golf: GAME_ART.gtt_stroke_play,
  card: GAME_ART.gtt_generic_card,
  yard: GAME_ART.gtt_generic_yard,
  bar: GAME_ART.gtt_generic_bar,
  other: GAME_ART.gtt_manual,
};
