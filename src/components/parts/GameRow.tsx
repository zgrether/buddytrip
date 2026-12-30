import Link from "next/link";
import type { ReactNode } from "react";
import type { GameArt } from "@/lib/gameArt";
import type { CrewColor } from "@/lib/storedNames";
import { CrewStrip } from "./CrewDot";
import { InReview } from "./InReview";
import { LivePill } from "./LivePill";
import { GameGlyph, GameTile } from "./GameGlyph";

/** The finger is down, and then it's being opened. Neither row asks the server for its page before that. */
interface Opening {
  onPress?: () => void;
  /** Told not to, the link itself goes nowhere. */
  onOpen?: (e: { preventDefault: () => void }) => void;
}

/** `ds.game_row` outside its crew: a game that's on, under its crew's color and name. A live one says so at the end of its name's line. */
export function GameRow({ href, art, name, line, crew, crewName, live, onPress, onOpen }: { href: string; art: GameArt; name: string; line?: ReactNode; crew?: CrewColor; crewName?: string; live?: boolean } & Opening) {
  return (
    <Link href={href} prefetch={false} onPointerDown={onPress} onNavigate={onOpen} className="block overflow-hidden rounded-[14px] bg-card shadow-card-lift">
      {crew && <CrewStrip color={crew} />}
      <span className="flex items-center gap-[11px] px-[11px] py-[9px]">
        <GameTile art={art} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate type-row-title">{name}</span>
            {live && <LivePill />}
          </span>
          {crewName && <span className="truncate type-meta text-quiet">{crewName}</span>}
          {typeof line === "string" ? <span className="truncate type-sub text-quiet">{line}</span> : line}
        </span>
      </span>
    </Link>
  );
}

/** `ds.finished_row`: a finished game in Your games, who won it and the day. In review, the badge has the day's place. */
export function FinishedRow({ href, art, name, line, day, inReview, onPress, onOpen }: { href: string; art: GameArt; name: string; line: string; day: string; inReview: boolean } & Opening) {
  return (
    <Link href={href} prefetch={false} onPointerDown={onPress} onNavigate={onOpen} className="flex min-h-16 items-center gap-[11px] px-[11px] py-2">
      <GameTile art={art} size={38} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate type-row-title">{name}</span>
        <span className="line-clamp-2 type-sub text-quiet">{line}</span>
      </span>
      {inReview ? <InReview /> : <span className="shrink-0 type-sub text-quiet">{day}</span>}
    </Link>
  );
}

/** `ds.recent_row`: a finished game, its crew if it has one, and the day. In review, the badge has the day's place, and the day goes under a name with nothing else there. */
export function RecentRow({ href, art, name, crew, day, inReview, onPress, onOpen }: { href: string; art: GameArt; name: string; crew?: string; day: string; inReview: boolean } & Opening) {
  const under = crew || (inReview && day);
  return (
    <Link href={href} prefetch={false} onPointerDown={onPress} onNavigate={onOpen} className="flex min-h-[52px] items-center gap-2.5 border-b border-line px-2.5 py-1 group-last:border-b-0">
      <GameGlyph name={art.glyph} size={18} className="shrink-0 text-quiet" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate type-body">{name}</span>
        {under && <span className="truncate type-meta text-quiet">{under}</span>}
      </span>
      {inReview ? <InReview /> : <span className="shrink-0 pr-1 type-sub text-quiet">{day}</span>}
    </Link>
  );
}
