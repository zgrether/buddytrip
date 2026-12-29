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

const BOX = "flex w-10 justify-end whitespace-nowrap type-score tabular-nums";

/**
 * `ds.score_table`: names across the top, a row for each round, and TOTAL with whoever leads in Ink. The rounds
 * scroll between the names and TOTAL, which stay in view.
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
  const grid = { display: "grid", gridTemplateColumns: `${lowWins ? 68 : 44}px repeat(${Math.max(1, columns.length)}, minmax(48px, 1fr))` };
  const chosenRow = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const round = selected?.round;
  // In braces: Chrome's `scrollIntoView` returns a promise, which React would take for a cleanup.
  // Again when the table changes height, as when the phone is turned.
  useEffect(() => {
    const show = () => {
      chosenRow.current?.scrollIntoView({ block: "nearest" });
    };
    show();
    const watch = new ResizeObserver(show);
    if (rows.current) watch.observe(rows.current);
    return () => watch.disconnect();
  }, [round]);

  return (
    <div className={`min-h-0 overflow-x-auto rounded-xl border-[1.5px] border-line bg-card ${finished ? "" : "max-lg:flex-1"}`}>
      <div role="grid" aria-label="Scores" className="flex h-full min-w-fit flex-col">
        <div role="row" className="min-h-12 shrink-0 border-b-2 border-ink" style={grid}>
          <span role="columnheader" aria-label={roundWord} />
          <SheetNames names={columns} chosen={selected?.unitId} />
        </div>
        <div ref={rows} role="rowgroup" className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain" onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}>
          {scrolled && <span aria-hidden="true" className="pointer-events-none sticky top-0 z-10 -mb-[18px] block h-[18px] bg-linear-to-b from-card to-transparent" />}
          {[...(start ? [START_ROUND] : []), ...Array.from({ length: rounds }, (_, i) => i + 1)].map((r) => (
            <div key={r} role="row" ref={r === round ? chosenRow : undefined} className={`border-b border-page ${finished ? "h-[30px] last:border-b-0" : "h-[41px] lg:h-[45px]"}`} style={grid}>
              <span role="rowheader" className="flex items-center justify-center type-meta text-quiet">{r === START_ROUND ? SHEET_WORD.start : r}</span>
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
                  <button key={c.id} type="button" role="gridcell" aria-label={label} aria-selected={on} className={`cursor-pointer touch-manipulation ${look}`} onClick={() => pick(r)}>{face}</button>
                ) : (
                  <span key={c.id} role="gridcell" aria-label={label} className={look}>{face}</span>
                );
              })}
            </div>
          ))}
        </div>
        <div role="row" className="h-[50px] shrink-0 border-t-2 border-ink" style={grid}>
          <span role="rowheader" className="flex flex-col items-center justify-center whitespace-nowrap type-label text-quiet">
            <span>{SHEET_WORD.total}</span>
            {lowWins && <span className="text-pen-text">{SHEET_WORD.lowWins}</span>}
          </span>
          {columns.map((c) => (
            <span key={c.id} role="gridcell" data-leads={c.leads} aria-label={`${c.name}: ${c.total}`} className="flex justify-center p-1.5">
              <span className={`flex w-full max-w-[68px] items-center justify-center ${c.leads ? "rounded-lg bg-ink text-paper" : ""}`}><span className={BOX}>{scoreText(c.total)}</span></span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
