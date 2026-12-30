"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { gameLockState } from "@/lib/gameLifecycle";
import { FinishCard } from "@/components/parts/FinishCard";
import { ScoreTable } from "@/components/parts/ScoreTable";
import { cellKey } from "@/lib/entryOrder";
import type { PlayedGame } from "@/lib/playedGame";
import { cellAfter, correctionAfter, whereNext, type SheetCell } from "@/lib/sheets/cells";
import { rulesOf } from "@/lib/sheets/library";
import { labelOf, roundOf, sheetState, sheetUnits, START_ROUND, unitName } from "@/lib/sheets/result";
import { afterWords, finishWord, leadWords, SHEET_WORD } from "@/lib/vocabulary";
import { EntryNotices, type EntryNoticesProps } from "./EntryNotices";
import { ENTRY_PANELS, type EntryPanelProps } from "./entryPanels";

export interface ScoreSheetProps extends Pick<EntryNoticesProps, "unsaved" | "onRetry" | "newer"> {
  /** With this phone's own entries on it. */
  game: PlayedGame;
  /** Whose scores this person may enter. Nobody's once it's finished. */
  mayScore: (unitId: string) => boolean;
  onEnter: (cell: SheetCell, value: number | null) => void;
  /** For whoever may finish it: on a card above the keypad while a new round is still empty. */
  onFinish?: () => void;
  /** Something is open over it. */
  covered?: boolean;
  /** Above the names. */
  top?: ReactNode;
  /** Right under the scores, whether or not the panel is open. */
  under?: ReactNode;
  /** Beneath everything else. */
  foot?: ReactNode;
  /** A question about the whole sheet, in place of the keypad and the foot. No score is chosen while it's there. */
  asking?: ReactNode;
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
export function ScoreSheet({ game, mayScore, onEnter, onFinish, covered = false, unsaved, onRetry, newer, top, under, foot, asking, panels = ENTRY_PANELS, waiting }: ScoreSheetProps) {
  const rules = useMemo(() => rulesOf(game.config), [game.config]);
  const units = useMemo(() => sheetUnits(rules, game), [rules, game]);
  const mine = units.filter(mayScore);
  const { isCorrecting: correcting, isLocked: finished } = gameLockState(game);
  const [chosen, choose] = useState<SheetCell | null>(() =>
    correcting ? null : whereNext(mine, game.scores, sheetState(rules, units, game.scores).rounds, game.players),
  );
  const [draft, setDraft] = useState<{ cell: SheetCell; value: number | null; text?: string } | null>(null);

  const selected = chosen && mine.includes(chosen.unitId) ? chosen : null;
  const typing = draft && same(draft.cell, selected) ? draft : null;
  const scores = typing ? withScore(game.scores, typing.cell, typing.value) : game.scores;
  const state = sheetState(rules, units, scores);
  const values = new Map(scores.map((s) => [keyOf(s.unitId, roundOf(s.label)), s.value]));
  const saved = new Map(game.scores.map((s) => [keyOf(s.unitId, roundOf(s.label)), s.value]));
  // One empty round after the last to score in, and in a correction too: it may be a round that was missed (Zach, 29 Dec).
  // From what's entered and not what's being typed, so TOTAL doesn't move under the first digit (P2-23).
  const played = sheetState(rules, units, game.scores).rounds;
  const rows = Math.max(played + (!finished && (mine.length || !played) ? 1 : 0), selected?.round ?? 0);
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
    pick(correcting ? correctionAfter(selected, mine, Math.max(rows, state.rounds + 1)) : cellAfter(selected, mine, scores, state.rounds, game.players));
  };

  useEffect(() => {
    if (!selected || waiting || asking) return;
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

  // Between rounds: nobody has a score in the one being asked for, and an earlier one has some.
  const between = !!selected && !scores.some((s) => s.value !== null && roundOf(s.label) === selected.round) && scores.some((s) => s.value !== null && roundOf(s.label) !== START_ROUND && roundOf(s.label) < selected.round);
  const leaders = state.places.filter((p) => p.place === 1);
  const panelAt = selected ?? (waiting && !units.length ? NOWHERE : null);
  const Panel = panels[rules.entry];
  const unitOf = (round: number) => (round === START_ROUND ? SHEET_WORD.start : `${rules.roundWord} ${round}`);

  return (
    <div className="mx-auto flex min-h-0 w-full flex-1 flex-col gap-3 p-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:max-w-[1040px] lg:flex-row lg:items-start lg:justify-center lg:gap-10 lg:pt-6">
      <div className="flex min-h-[190px] w-full flex-1 flex-col gap-2 lg:max-h-full lg:max-w-[560px]">
        {top}
        <ScoreTable
          finished={finished}
          lowWins={rules.wins === "lowest"}
          columns={units.map((id) => ({
            id, name: nameOf(id), total: state.totals[id],
            leads: state.places.some((p) => p.unitId === id && p.place === 1),
          }))}
          rounds={rows}
          start={start}
          roundWord={rules.roundWord}
          cellAt={(id, round) => ({ text: same(typing?.cell, { unitId: id, round }) ? typing?.text : undefined, value: values.get(keyOf(id, round)) ?? null, unsaved: unsaved?.status[keyOf(id, round)] === "error" })}
          selected={selected}
          onSelect={(id) => (mayScore(id) && !waiting && !asking ? (round) => pick({ unitId: id, round }) : undefined)}
        />
        <EntryNotices
          newer={newer}
          unsaved={unsaved}
          onRetry={onRetry}
          tell={(r) => mayScore(r.unitId) && !(selected && r.key === keyOf(selected.unitId, selected.round))}
          nameOf={nameOf}
          unitOf={(label) => unitOf(roundOf(label))}
        />
        {under}
        {!panelAt && (asking || foot)}
      </div>
      {panelAt && (
        <div className="flex w-full shrink-0 flex-col gap-2 lg:w-[366px]">
          {/* Drawn while the game is on its way too, so the sheet doesn't move when it's in. */}
          {!asking && onFinish && between && leaders.length > 0 && (
            <FinishCard title={leadWords(leaders.map((p) => nameOf(p.unitId)), leaders[0].total)} sub={afterWords(state.rounds, rules.roundWord)} action={finishWord(false)} onFinish={onFinish} inert={!!waiting} />
          )}
          {!asking && <Panel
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
          />}
          {asking || foot}
        </div>
      )}
    </div>
  );
}

const withScore = (scores: PlayedGame["scores"], cell: SheetCell, value: number | null): PlayedGame["scores"] => {
  const label = labelOf(cell.round);
  const others = scores.filter((s) => s.unitId !== cell.unitId || s.label !== label);
  // Changing a score doesn't change when its round began.
  const at = scores.find((s) => s.unitId === cell.unitId && s.label === label)?.at;
  return value === null ? others : [...others, { unitId: cell.unitId, label, value, at }];
};
