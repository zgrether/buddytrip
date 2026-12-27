"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { SHEET_WORD } from "@/lib/vocabulary";
import { scoreText } from "./scoreText";

export interface ScoreColumn {
  id: string;
  name: string;
  /** Invited and not signed up yet. */
  pending?: boolean;
  total: number;
  leads: boolean;
}
export interface TableCell {
  value: number | null;
  /** Its score hasn't reached the server, and the phone has stopped trying by itself. */
  unsaved?: boolean;
}

const BOX = "flex w-10 justify-end whitespace-nowrap type-score tabular-nums";

/**
 * `ds.score_table`: names across the top, a row for each round, and TOTAL with whoever leads in Ink. The rounds
 * scroll between the names and TOTAL, which stay in view.
 */
export function ScoreTable({ columns, rounds, roundWord, cellAt, selected, onSelect }: {
  columns: ScoreColumn[];
  /** How many rows to draw. */
  rounds: number;
  roundWord: string;
  cellAt: (columnId: string, round: number) => TableCell;
  selected?: { unitId: string; round: number } | null;
  /** Undefined where this person can't enter a score. */
  onSelect?: (columnId: string) => ((round: number) => void) | undefined;
}) {
  const grid = { display: "grid", gridTemplateColumns: `44px repeat(${columns.length}, minmax(48px, 1fr))` };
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
    <div className="min-h-0 overflow-x-auto rounded-xl border-[1.5px] border-line bg-card max-lg:flex-1">
      <div role="grid" aria-label="Scores" className="flex h-full min-w-fit flex-col">
        <div role="row" className="min-h-12 shrink-0 border-b-2 border-ink" style={grid}>
          <span role="columnheader" aria-label={roundWord} />
          <Names columns={columns} chosen={selected?.unitId} />
        </div>
        <div ref={rows} role="rowgroup" className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain" onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}>
          {scrolled && <span aria-hidden="true" className="pointer-events-none sticky top-0 z-10 -mb-[18px] block h-[18px] bg-linear-to-b from-card to-transparent" />}
          {Array.from({ length: rounds }, (_, i) => i + 1).map((r) => (
            <div key={r} role="row" ref={r === round ? chosenRow : undefined} className="h-[41px] border-b border-page lg:h-[45px]" style={grid}>
              <span role="rowheader" className="flex items-center justify-center type-meta text-quiet">{r}</span>
              {columns.map((c) => {
                const { value, unsaved } = cellAt(c.id, r);
                const on = selected?.unitId === c.id && r === round;
                const pick = onSelect?.(c.id);
                const look = `flex items-center justify-center ${on ? "m-0.5 rounded-md bg-chosen shadow-[inset_0_0_0_2px_var(--color-pen-text)]" : ""}`;
                const face = <span className={`${BOX} ${unsaved ? "text-waiting-text" : ""}`}>{value === null ? "" : scoreText(value)}</span>;
                const label = `${c.name}, ${roundWord} ${r}: ${value ?? "empty"}${unsaved ? ", not saved" : ""}`;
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
          <span role="rowheader" className="flex items-center justify-center type-label text-quiet">{SHEET_WORD.total}</span>
          {columns.map((c) => (
            <span key={c.id} role="gridcell" data-leads={c.leads} aria-label={`${c.name}: ${c.total}`} className={`flex items-center justify-center ${c.leads ? "m-1.5 rounded-lg bg-ink text-paper" : ""}`}>
              <span className={BOX}>{scoreText(c.total)}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

const NAME_SIZE = { most: 16, least: 12 };

/** One size for every name, shrunk together until the longest fits (Zach, 19 Dec). Past the smallest, it's cut short. */
function Names({ columns, chosen }: { columns: ScoreColumn[]; chosen?: string }) {
  const row = useRef<HTMLDivElement>(null);
  const names = columns.map((c) => c.name).join("\n");
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const fit = () => {
      const labels = [...el.querySelectorAll<HTMLElement>("[data-name]")];
      el.style.setProperty("--name-size", `${NAME_SIZE.most}px`);
      const ratio = Math.min(1, ...labels.map((l) => l.clientWidth / Math.max(l.scrollWidth, 1)));
      el.style.setProperty("--name-size", `${Math.max(NAME_SIZE.least, Math.floor(NAME_SIZE.most * ratio))}px`);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    // The names are measured again once the real font is in.
    void document.fonts?.ready.then(fit);
    return () => watch.disconnect();
  }, [names]);
  return (
    <div ref={row} className="col-span-full col-start-2 grid grid-cols-subgrid">
      {columns.map((c) => (
        <span key={c.id} role="columnheader" className={`flex min-w-0 flex-col items-center justify-center px-1 ${c.id === chosen ? "shadow-[inset_0_-4px_0_var(--color-pen-text)]" : ""}`}>
          {/* art: sized to its column */}
          <span data-name className="block w-full truncate text-center type-row-title" style={{ fontSize: "var(--name-size)" }}>{c.name}</span>
          {c.pending && <span className="type-meta text-waiting-text">{SHEET_WORD.pending}</span>}
        </span>
      ))}
    </div>
  );
}
