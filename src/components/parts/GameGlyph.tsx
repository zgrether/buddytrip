import type { CSSProperties } from "react";
import type { GameArt } from "@/lib/gameArt";
import type { TeamColorName } from "@/lib/storedNames";
import { GLYPH_PATHS, type GlyphName } from "./glyphPaths";

/** `ds.glyph`: a game's drawn glyph, in the text color around it. */
export function GameGlyph({ name, size = 24, className, style }: { name: GlyphName; size?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} style={style} data-glyph={name}>
      <path fillRule="evenodd" d={GLYPH_PATHS[name]} />
    </svg>
  );
}

/** Tailwind finds a class only where it's written out. */
const TINT: Record<TeamColorName, string> = {
  red: "bg-team-red-tint",
  orange: "bg-team-orange-tint",
  yellow: "bg-team-yellow-tint",
  lime: "bg-team-lime-tint",
  green: "bg-team-green-tint",
  blue: "bg-team-blue-tint",
  purple: "bg-team-purple-tint",
  pink: "bg-team-pink-tint",
};

/** `ds.tile` with a game's glyph in it: Ink on the game's tint, and grey until scoring is on. */
export function GameTile({ art, size = 44, on = true }: { art: GameArt; size?: number; on?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center ${on ? `${TINT[art.tint]} text-ink` : "bg-raised text-quiet"}`}
      style={{ width: size, height: size, borderRadius: Math.floor(size / 4) }}
    >
      <GameGlyph name={art.glyph} size={Math.round(size * 0.59)} />
    </span>
  );
}
