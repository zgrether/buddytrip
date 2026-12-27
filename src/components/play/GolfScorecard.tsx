"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { BottomSheet } from "@/components/parts/Overlay";
import { ScoreMark } from "@/components/parts/ScoreMark";
import type { ScoreUnit } from "@/components/games/types";
import { netEntries, type PlayedGame, type StrokeCard } from "@/lib/playedGame";
import { stablefordPoints } from "@/lib/stableford";
import { teeFromSchema } from "@/lib/strokePlayConfig";
import { GOLF_WORD, SHEET_WORD } from "@/lib/vocabulary";

const sum = (list: (number | null | undefined)[]) => {
  const known = list.filter((n) => n != null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
};
const NAME = "sticky left-0 z-10 w-[84px] min-w-[84px] max-w-[84px] truncate pr-1 pl-4 text-left";
const HOLE = "w-[30px] min-w-[30px] p-0 text-center";
const SUM = "w-11 min-w-11 p-0 text-center";

/**
 * The whole round, behind the hole strip's middle (p-Golf3CardStroke): the course's lines, then the players. It never
 * takes a score; tapping one goes to that hole.
 */
export function GolfScorecard({ game, courseName, card, at, unsaved, onPick, onClose }: {
  game: PlayedGame;
  courseName: string | null;
  card: StrokeCard;
  /** The hole on screen, by its label. */
  at: string;
  unsaved: (playerId: string, hole: string) => boolean;
  onPick: (hole: string, playerId: string) => void;
  onClose: () => void;
}) {
  const { units, values, pips, rubric } = card;
  const front = units.filter((u) => u.section === "front");
  const back = units.filter((u) => u.section === "back");
  const has = { par: units.every((u) => u.par != null), yards: units.some((u) => u.yardage != null), index: units.every((u) => u.strokeIndex != null) };
  const tee = teeFromSchema(game.scorecardSchema);
  const net = new Map(netEntries(card).map((e) => [`${e.participant_id} ${e.unit_label}`, e.value]));
  const pointsOf = (id: string, u: ScoreUnit) => {
    const value = net.get(`${id} ${u.label}`);
    return rubric && u.par != null && value !== undefined ? stablefordPoints(value - u.par, rubric) : undefined;
  };
  // With points, the handicap is already in them.
  const showNet = !rubric && game.players.some((p) => pips[p.id]?.size);

  // The hole they came from, in view.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = scroller.current;
    const hole = box?.querySelector<HTMLElement>("[data-at]");
    if (box && hole) box.scrollLeft = hole.offsetLeft - box.clientWidth / 2;
  }, []);

  /** A row across the holes, with Out and In when there are two nines, and what it comes to pinned at the right. */
  const line = (key: string, name: ReactNode, look: { row: string; name: string; cell: string }, cell: (u: ScoreUnit) => ReactNode, of: (list: ScoreUnit[]) => ReactNode, last: ReactNode = null, head = false) => {
    const Cell = head ? "th" : "td";
    const one = (u: ScoreUnit) => <Cell key={u.label} data-at={head && u.label === at ? "" : undefined} className={`${HOLE} ${look.cell}`}>{cell(u)}</Cell>;
    return (
      <tr key={key} className={look.row}>
        <th scope="row" className={`${NAME} ${look.row} ${look.name}`}>{name}</th>
        {front.map(one)}
        {back.length > 0 && <Cell className={`${SUM} ${look.cell}`}>{of(front)}</Cell>}
        {back.map(one)}
        {back.length > 0 && <Cell className={`${SUM} ${look.cell}`}>{of(back)}</Cell>}
        <Cell className={`${SUM} sticky z-10 border-l border-line bg-page ${showNet ? "right-11" : "right-0"} ${look.cell}`}>{of(units)}</Cell>
        {showNet && <Cell className={`${SUM} sticky right-0 z-10 bg-page ${look.cell}`}>{last}</Cell>}
      </tr>
    );
  };
  const label = "type-label text-quiet";
  const small = "type-meta text-quiet";

  return (
    <BottomSheet wide title={courseName ?? GOLF_WORD.scorecard} onClose={onClose}>
      <div ref={scroller} className="relative -mx-4 shrink-0 overflow-x-auto overscroll-x-contain border-y border-line">
        <table aria-label={GOLF_WORD.scorecard} className="min-w-full border-separate border-spacing-0">
          <thead>
            {line("hole", GOLF_WORD.cardHole, { row: "h-9 bg-raised", name: label, cell: "type-chip" }, (u) => u.label, (list) => (list === units ? SHEET_WORD.total : list === front ? GOLF_WORD.out : GOLF_WORD.in), GOLF_WORD.net, true)}
          </thead>
          <tbody>
            {has.yards && line("yards", tee?.name ?? GOLF_WORD.yards, { row: "h-[31px] bg-chosen", name: "type-chip", cell: "type-meta" }, (u) => u.yardage, (list) => sum(list.map((u) => u.yardage)))}
            {has.par && line("par", GOLF_WORD.par, { row: "h-[31px] bg-page", name: label, cell: "type-time" }, (u) => u.par, (list) => sum(list.map((u) => u.par)))}
            {has.index && line("index", GOLF_WORD.index, { row: "h-[31px] bg-card", name: label, cell: small }, (u) => u.strokeIndex, () => null)}
            {game.players.flatMap((p, i) => {
              const row = i % 2 ? "bg-page" : "bg-card";
              return [
                line(
                  p.id, p.name, { row: `h-[41px] ${row}`, name: "type-body-strong", cell: "type-time" },
                  (u) => {
                    const score = values[p.id][u.label];
                    const failed = unsaved(p.id, u.label);
                    return (
                      <button
                        type="button"
                        aria-label={`${p.name}, ${GOLF_WORD.hole(u.label)}: ${score ?? "empty"}${failed ? ", not saved" : ""}`}
                        onClick={() => onPick(u.label, p.id)}
                        className={`relative flex h-10 w-full cursor-pointer items-center justify-center ${failed ? "text-waiting-text" : ""}`}
                      >
                        {score !== undefined && <ScoreMark score={score} par={u.par} />}
                        {pips[p.id]?.has(u.label) && <span aria-hidden="true" data-testid="stroke-dot" className="absolute top-1 right-0.5 size-1 rounded-full bg-ink" />}
                      </button>
                    );
                  },
                  (list) => sum(list.map((u) => values[p.id][u.label])),
                  sum(units.map((u) => net.get(`${p.id} ${u.label}`))),
                ),
                ...(rubric ? [line(`${p.id} points`, GOLF_WORD.points, { row: `h-7 ${row}`, name: label, cell: "type-chip text-quiet" }, (u) => pointsOf(p.id, u), (list) => sum(list.map((u) => pointsOf(p.id, u))))] : []),
              ];
            })}
          </tbody>
        </table>
      </div>
      {has.par && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 pt-1 type-meta text-quiet">
          {([[2, "eagle"], [3, "birdie"], [4, "par"], [5, "bogey"], [6, "double"]] as const).map(([score, name]) => (
            <span key={name} className="flex items-center gap-1.5"><span className="text-ink"><ScoreMark score={score} par={4} /></span>{GOLF_WORD.marks[name]}</span>
          ))}
        </div>
      )}
    </BottomSheet>
  );
}
