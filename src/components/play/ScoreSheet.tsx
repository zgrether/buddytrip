"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { gameLockState } from "@/lib/gameLifecycle";
import { StatusChip } from "@/components/parts/StatusChip";
import { ScoreTable } from "@/components/parts/ScoreTable";
import { NewerScore } from "@/components/parts/NewerScore";
import { cellKey } from "@/lib/entryOrder";
import type { Replaced } from "@/lib/entrySaver";
import type { PlayedGame } from "@/lib/playedGame";
import { cellAfter, correctionAfter, whereNext, type SheetCell } from "@/lib/sheets/cells";
import { rulesOf } from "@/lib/sheets/library";
import { labelOf, roundOf, sheetState, sheetUnits, START_ROUND, unitName } from "@/lib/sheets/result";
import { SHEET_WORD, unsavedWords } from "@/lib/vocabulary";
import { ENTRY_PANELS, type EntryPanelProps } from "./entryPanels";

export interface ScoreSheetProps {
  /** With this phone's own entries on it. */
  game: PlayedGame;
  /** Whose scores this person may enter. Nobody's once it's finished. */
  mayScore: (unitId: string) => boolean;
  onEnter: (cell: SheetCell, value: number | null) => void;
  /** Something is open over it. */
  covered?: boolean;
  /** Entries that aren't saved, by `cellKey`. */
  unsaved?: { status: Record<string, "saving" | "error">; refusals: Record<string, string> };
  onRetry?: () => void;
  /** This person's scores that arrived late and lost to someone else's newer ones. */
  newer?: { replaced: Replaced[]; answered: number; use: (key: string) => void; keep: (key: string) => void };
  /** Above the names. */
  top?: ReactNode;
  /** Beneath everything else. */
  foot?: ReactNode;
  panels?: typeof ENTRY_PANELS;
  /** Drawn from what was known before the game was read, which may be nothing. It takes no scores yet. */
  waiting?: EntryPanelProps["waiting"];
}

/** Before anything is known, the panel is there and is for nobody. */
const NOWHERE: SheetCell = { unitId: "", round: 1 };
const same = (a: SheetCell | null | undefined, b: SheetCell | null | undefined) => a?.unitId === b?.unitId && a?.round === b?.round;
const keyOf = (unitId: string, round: number) => cellKey({ kind: "score", unitId, label: labelOf(round) });

/**
 * A game's score sheet: the names, the rounds, TOTAL, and the panel that takes a round (GAME_LOOP.md section 5).
 * It reads the game's properties, and never asks which game it is or how a round is entered.
 */
export function ScoreSheet({ game, mayScore, onEnter, covered = false, unsaved, onRetry, newer, top, foot, panels = ENTRY_PANELS, waiting }: ScoreSheetProps) {
  const rules = useMemo(() => rulesOf(game.config), [game.config]);
  const units = useMemo(() => sheetUnits(rules, game), [rules, game]);
  const mine = units.filter(mayScore);
  const { isCorrecting: correcting, isLocked: finished } = gameLockState(game);
  const [chosen, choose] = useState<SheetCell | null>(() =>
    correcting ? null : whereNext(mine, game.scores, sheetState(rules, units, game.scores).rounds),
  );
  const [draft, setDraft] = useState<{ cell: SheetCell; value: number | null; text?: string } | null>(null);

  const selected = chosen && mine.includes(chosen.unitId) ? chosen : null;
  const typing = draft && same(draft.cell, selected) ? draft : null;
  const scores = typing ? withScore(game.scores, typing.cell, typing.value) : game.scores;
  const state = sheetState(rules, units, scores);
  const values = new Map(scores.map((s) => [keyOf(s.unitId, roundOf(s.label)), s.value]));
  const saved = new Map(game.scores.map((s) => [keyOf(s.unitId, roundOf(s.label)), s.value]));
  // One empty round after the last to score in, and none to add while a finished game is corrected.
  const rows = Math.max(state.rounds, sheetState(rules, units, game.scores).rounds) + (correcting || finished ? 0 : mine.length || !state.rounds ? 1 : 0);
  /** Someone joined late, at a number of their own. */
  const start = game.scores.some((s) => roundOf(s.label) === START_ROUND);
  const nameOf = (id: string) => unitName(game, id);

  const pick = (cell: SheetCell | null) => {
    setDraft(null);
    choose(cell);
  };
  /** The scores as they are with what was just entered, which `game` doesn't have yet. */
  const next = () => {
    if (!selected) return;
    pick(correcting ? correctionAfter(selected, mine, rows) : cellAfter(selected, mine, scores, state.rounds));
  };

  useEffect(() => {
    if (!selected || waiting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("[role=dialog]") || (e.target as HTMLElement).closest?.("input, textarea, select")) return;
      const by = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (!by) return;
      e.preventDefault();
      const unitId = mine[mine.indexOf(selected.unitId) + by[0]];
      const round = selected.round + by[1];
      if (unitId && round >= (start ? START_ROUND : 1) && round <= rows) pick({ unitId, round });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const panelAt = selected ?? (waiting && !units.length ? NOWHERE : null);
  const Panel = panels[rules.entry];
  // One about the cell they're on waits until they move on.
  const told = (newer?.replaced ?? []).filter((r) => mayScore(r.unitId) && !(selected && r.key === keyOf(selected.unitId, selected.round)));
  const unitOf = (round: number) => (round === START_ROUND ? SHEET_WORD.start : `${rules.roundWord} ${round}`);
  const failed = Object.keys(unsaved?.status ?? {}).filter((k) => unsaved!.status[k] === "error");
  const refused = failed.map((k) => unsaved!.refusals[k]).find(Boolean);

  return (
    <div className="mx-auto flex min-h-0 w-full flex-1 flex-col gap-3 p-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:max-w-[1040px] lg:flex-row lg:items-start lg:justify-center lg:gap-10 lg:pt-6">
      <div className="flex min-h-[190px] w-full flex-1 flex-col gap-2 lg:max-h-full lg:max-w-[560px]">
        {top}
        <ScoreTable
          finished={finished}
          columns={units.map((id) => ({
            id, name: nameOf(id), total: state.totals[id],
            leads: state.places.some((p) => p.unitId === id && p.place === 1),
          }))}
          rounds={rows}
          start={start}
          roundWord={rules.roundWord}
          cellAt={(id, round) => ({ text: same(typing?.cell, { unitId: id, round }) ? typing?.text : undefined, value: values.get(keyOf(id, round)) ?? null, unsaved: unsaved?.status[keyOf(id, round)] === "error" })}
          selected={selected}
          onSelect={(id) => (mayScore(id) && !waiting ? (round) => pick({ unitId: id, round }) : undefined)}
        />
        {newer && told[0] && (
          <NewerScore
            key={told[0].key}
            by={told[0].by}
            whose={nameOf(told[0].unitId)}
            unit={unitOf(roundOf(told[0].label))}
            was={told[0].was}
            now={told[0].now}
            place={newer.answered + 1}
            of={newer.answered + told.length}
            onUse={() => newer.use(told[0].key)}
            onKeep={() => newer.keep(told[0].key)}
          />
        )}
        {failed.length > 0 && (
          <div role="status" className="flex items-center justify-between gap-2 px-1">
            <StatusChip kind={refused ? "danger" : "waiting"}>{refused ?? unsavedWords(failed.length)}</StatusChip>
            {!refused && <button type="button" onClick={onRetry} className="min-h-11 cursor-pointer px-2 type-body-strong text-pen-text">{SHEET_WORD.tryAgain}</button>}
          </div>
        )}
        {!panelAt && foot}
      </div>
      {panelAt && (
        <div className="flex w-full shrink-0 flex-col gap-2 lg:w-[366px]">
          <Panel
            key={keyOf(panelAt.unitId, panelAt.round)}
            cell={panelAt}
            unit={!panelAt.unitId ? "" : unitOf(panelAt.round)}
            who={nameOf(panelAt.unitId)}
            held={saved.get(keyOf(panelAt.unitId, panelAt.round)) ?? null}
            onDraft={(typed) => setDraft(typed ? { cell: panelAt, ...typed } : null)}
            waiting={waiting}
            covered={covered}
            onEnter={onEnter}
            onNext={next}
          />
          {foot}
        </div>
      )}
    </div>
  );
}

const withScore = (scores: PlayedGame["scores"], cell: SheetCell, value: number | null): PlayedGame["scores"] => {
  const label = labelOf(cell.round);
  const others = scores.filter((s) => s.unitId !== cell.unitId || s.label !== label);
  return value === null ? others : [...others, { unitId: cell.unitId, label, value }];
};
