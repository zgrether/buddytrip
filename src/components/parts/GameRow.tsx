import Link from "next/link";
import type { GameArt } from "@/lib/gameArt";
import type { CrewColor } from "@/lib/storedNames";
import { CrewStrip } from "./CrewDot";
import { GameGlyph, GameTile } from "./GameGlyph";

/** `ds.game_row` outside its crew: a game that's on, under its crew's color. */
export function GameRow({ href, art, name, sub, crew }: { href: string; art: GameArt; name: string; sub: string; crew?: CrewColor }) {
  return (
    <Link href={href} className="block overflow-hidden rounded-[14px] bg-card shadow-card-lift">
      {crew && <CrewStrip color={crew} />}
      <span className="flex items-center gap-[11px] px-[11px] py-[9px]">
        <GameTile art={art} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate type-row-title">{name}</span>
          <span className="truncate type-sub text-quiet">{sub}</span>
        </span>
      </span>
    </Link>
  );
}

/** `ds.recent_row`: a finished game, its crew if it has one, and the day. */
export function RecentRow({ href, art, name, crew, day }: { href: string; art: GameArt; name: string; crew?: string; day: string }) {
  return (
    <Link href={href} className="flex min-h-[52px] items-center gap-2.5 border-b border-line px-2.5 py-1 group-last:border-b-0">
      <GameGlyph name={art.glyph} size={18} className="shrink-0 text-quiet" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate type-body">{name}</span>
        {crew && <span className="truncate type-meta text-quiet">{crew}</span>}
      </span>
      <span className="shrink-0 pr-1 type-sub text-quiet">{day}</span>
    </Link>
  );
}
