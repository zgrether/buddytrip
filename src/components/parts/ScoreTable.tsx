"use client";

import { useEffect, useRef, useState } from "react";
import { START_ROUND } from "@/lib/sheets/result";
import { SHEET_WORD } from "@/lib/vocabulary";
import { scoreText } from "./scoreText";
import { SheetNames } from "./SheetNames";

export interface ScoreColumn {
  id: string;
  name: string;
  total: number;
  leads: boolean;
}
export interface TableCell {
  value: number | null;
  /** Shown in the number's place. */
  text?: string;
  /** Its score hasn't reached the server, and the phone has stopped trying by itself. */
  unsaved?: boolean;
}

/** Ones over ones all the way down. A number too long for it stays centered in its column. */
const BOX = "flex min-w-9 justify-end whitespace-nowrap type-score tabular-nums";
/** The leader's box, as wide as its number with the same room on both sides, inside its column's 48px at the least. */
const leaderRoom = (text: string, columns: number) => (text.length > 4 ? "-mx-px px-px" : columns > 5 ? "-mx-1 px-1" : "-mx-1.5 px-1.5");
/** Stays put while the rest slides under it. */
const PINNED = "sticky left-0 z-10 bg-card";
const ROUND_WIDTH = 44;
const LOW_WINS_WIDTH = 68;

/**
 * `ds.score_table`: names across the top, a row for each round, and TOTAL with whoever leads in Ink. The names, TOTAL
 * and the round numbers stay in view. It is one scroller both ways: with the rounds in one of their own, a sideways
 * swipe on them went nowhere (P2-22).
 */
export function ScoreTable({ columns, rounds, start, roundWord, cellAt, selected, onSelect, finished, lowWins }: {
  columns: ScoreColumn[];
  /** How many rounds to draw. */
  rounds: number;
  /** A row of starting numbers above them, as round 0. */
  start?: boolean;
  roundWord: string;
  cellAt: (columnId: string, round: number) => TableCell;
  selected?: { unitId: string; round: number } | null;
  /** Undefined where this person can't enter a score. */
  onSelect?: (columnId: string) => ((round: number) => void) | undefined;
  /** Nobody taps it any more: shorter rows, and no taller than they are. */
  finished?: boolean;
  /** The lowest total wins: said under TOTAL. */
  lowWins?: boolean;
}) {
  const first = lowWins ? LOW_WINS_WIDTH : ROUND_WIDTH;
  const grid = { display: "grid", gridTemplateColumns: `${first}px repeat(${Math.max(1, columns.length)}, minmax(48px, 1fr))` };
  const chosenCell = useRef<HTMLButtonElement & HTMLSpanElement>(null);
  const table = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const { unitId, round } = selected ?? {};
  // The chosen cell is always on screen, clear of what is pinned (the table's scroll padding).
  // In braces: Chrome's `scrollIntoView` returns a promise, which React would take for a cleanup.
  // Again when the table changes size, as when the phone is turned.
  useEffect(() => {
    const show = () => {
      chosenCell.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    show();
    const watch = new ResizeObserver(show);
    if (table.current) watch.observe(table.current);
    return () => watch.disconnect();
  }, [unitId, round]);

  return (
    <div
      ref={table}
      className={`flex min-h-0 scroll-pt-12 scroll-pb-[50px] flex-col overflow-auto overscroll-contain rounded-xl border-[1.5px] border-line bg-card ${finished ? "" : "max-lg:flex-1"}`}
      style={{ scrollPaddingLeft: first }}
      onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}
    >
      <div role="grid" aria-label="Scores" className="flex min-w-fit shrink-0 grow flex-col">
        <div role="row" className="sticky top-0 z-20 min-h-12 shrink-0 border-b-2 border-ink bg-card" style={grid}>
          <span role="columnheader" aria-label={roundWord} className={PINNED} />
          <SheetNames names={columns} chosen={selected?.unitId} />
          {scrolled && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[calc(100%+2px)] h-[18px] bg-linear-to-b from-card to-transparent" />}
        </div>
        <div role="rowgroup" className="grow">
          {[...(start ? [START_ROUND] : []), ...Array.from({ length: rounds }, (_, i) => i + 1)].map((r) => (
            <div key={r} role="row" className={`border-b border-page ${finished ? "h-[30px] last:border-b-0" : "h-[41px] lg:h-[45px]"}`} style={grid}>
              <span role="rowheader" className={`flex items-center justify-center type-meta text-quiet ${PINNED}`}>{r === START_ROUND ? SHEET_WORD.start : r}</span>
              {columns.map((c) => {
                const { value, text, unsaved } = cellAt(c.id, r);
                const on = selected?.unitId === c.id && r === round;
                const pick = onSelect?.(c.id);
                const look = "flex justify-center p-0.5";
                const face = (
                  <span className={`flex w-full max-w-[76px] items-center justify-center ${on ? "rounded-md bg-chosen shadow-[inset_0_0_0_2px_var(--color-pen-text)]" : ""}`}>
                    <span className={`${BOX} ${unsaved ? "text-waiting-text" : ""}`}>{text ?? (value === null ? "" : scoreText(value))}</span>
                  </span>
                );
                const label = `${c.name}, ${r === START_ROUND ? SHEET_WORD.start : `${roundWord} ${r}`}: ${value ?? "empty"}${unsaved ? ", not saved" : ""}`;
                return pick ? (
                  <button key={c.id} ref={on ? chosenCell : undefined} type="button" role="gridcell" aria-label={label} aria-selected={on} className={`cursor-pointer touch-manipulation ${look}`} onClick={() => pick(r)}>{face}</button>
                ) : (
                  <span key={c.id} role="gridcell" aria-label={label} className={look}>{face}</span>
                );
              })}
            </div>
          ))}
        </div>
        <div role="row" className="sticky bottom-0 z-20 h-[50px] shrink-0 border-t-2 border-ink bg-card" style={grid}>
          <span role="rowheader" className={`flex flex-col items-center justify-center whitespace-nowrap type-label text-quiet ${PINNED}`}>
            <span>{SHEET_WORD.total}</span>
            {lowWins && <span className="text-pen-text">{SHEET_WORD.lowWins}</span>}
          </span>
          {columns.map((c) => (
            <span key={c.id} role="gridcell" data-leads={c.leads} aria-label={`${c.name}: ${c.total}`} className="flex items-center justify-center">
              <span className={BOX}>
                <span className={c.leads ? `flex h-9 items-center rounded-lg bg-ink text-paper ${leaderRoom(scoreText(c.total), columns.length)}` : ""}>{scoreText(c.total)}</span>
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
