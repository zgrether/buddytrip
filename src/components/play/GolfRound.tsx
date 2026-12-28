"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/parts/Button";
import { EntryLine } from "@/components/parts/EntryLine";
import { GolfPlayerRow } from "@/components/parts/GolfPlayerRow";
import { HoleSegments, HoleStrip } from "@/components/parts/HoleStrip";
import { GolfKeypad } from "@/components/parts/Keypad";
import { useHoleEntry } from "@/hooks/useHoleEntry";
import { cellKey } from "@/lib/entryOrder";
import { strokeTotals } from "@/lib/golf";
import { goesRound, holeInPlay, nextEmpty, pressGolf, type GolfKey } from "@/lib/golfEntry";
import { strokeCard, type PlayedGame } from "@/lib/playedGame";
import { GOLF_LINE_WORD, GOLF_WORD, holeWords } from "@/lib/vocabulary";
import { EntryNotices, type EntryNoticesProps } from "./EntryNotices";
import { GolfScorecard } from "./GolfScorecard";

const FROM_KEYBOARD: Record<string, GolfKey> = { "0": "10+", "+": "+1", "-": "-1", Enter: "next", Backspace: "back" };
const keyOf = (unitId: string, label: string) => cellKey({ kind: "score", unitId, label });

export interface GolfRoundProps extends Pick<EntryNoticesProps, "unsaved" | "onRetry" | "newer"> {
  /** With this phone's own entries on it. */
  game: PlayedGame;
  courseName?: string | null;
  /** Whose scores this person may enter. Nobody's once it's finished. */
  mayScore: (playerId: string) => boolean;
  onEnter: (playerId: string, hole: string, value: number | null) => void;
  /** Something is open over it. */
  covered?: boolean;
  /** The scorecard: whether it's open, and its way in and out. */
  card?: { open: boolean; onOpen: () => void; onClose: () => void };
  /** Drawn from what was known before the game was read, which may be nothing: no par, and no scores to enter yet. */
  waiting?: { says: string | null };
}

/** A round of stroke play, a hole at a time (GAME_LOOP.md section 5a; p2-GolfScore). */
export function GolfRound({ game, courseName = null, mayScore, onEnter, covered = false, card: sheet, unsaved, onRetry, newer, waiting }: GolfRoundProps) {
  const ids = game.players.map((p) => p.id);
  const mine = ids.filter(mayScore);
  const saved = strokeCard(game);
  const entry = useHoleEntry({
    covered,
    send: (playerId, hole, value) => value !== (saved.values[playerId]?.[hole] ?? null) && onEnter(playerId, hole, value),
  });
  const { hole: tappedOn, values: tapped } = entry.tapped;
  const scores = [...game.scores.filter((s) => !(s.label === tappedOn && s.unitId in tapped)), ...Object.entries(tapped).map(([unitId, value]) => ({ unitId, label: tappedOn, value }))];
  const card = strokeCard({ ...game, scores });
  const { units, values } = card;

  const [at, setAt] = useState(() => holeInPlay(units, mine.length ? mine : ids, values, scores));
  const unit = units[at];
  const [chosen, choose] = useState<string | null>(() => nextEmpty(mine, values, unit.label));
  const selected = chosen !== null && mine.includes(chosen) ? chosen : null;
  const totals = strokeTotals(game, card);
  const nameOf = (id: string) => game.players.find((p) => p.id === id)?.name ?? "";

  const goTo = (hole: number, playerId?: string) => {
    entry.sendAll();
    setAt(hole);
    choose(playerId && mine.includes(playerId) ? playerId : nextEmpty(mine, values, units[hole].label));
  };
  const onward = at < units.length - 1 ? () => goTo(at + 1) : undefined;
  // A round that began on 10 has the front nine to come.
  const nextHole = onward ?? (goesRound(units, mine, values, scores) ? () => goTo(0) : undefined);
  const back = at > 0 ? () => goTo(at - 1) : undefined;

  const onPress = (key: GolfKey) => {
    if (!selected) return;
    if (key === "next") return choose(nextEmpty(mine, values, unit.label, selected));
    entry.tap(selected, unit.label, pressGolf(values[selected][unit.label] ?? null, key));
  };

  const latest = useRef({ onPress, back, onward, selected });
  useEffect(() => {
    latest.current = { onPress, back, onward, selected };
  });
  useEffect(() => {
    if (waiting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("[role=dialog]")) return;
      const on = e.target as HTMLElement;
      // Enter on a button is that button's.
      if (on.closest?.("input, textarea, select") || (e.key === "Enter" && on.closest?.("button, a"))) return;
      const now = latest.current;
      const key = /^[1-9]$/.test(e.key) ? (e.key as GolfKey) : FROM_KEYBOARD[e.key];
      const move = { ArrowLeft: now.back, ArrowRight: now.onward }[e.key];
      if (!move && !(key && now.selected)) return;
      e.preventDefault();
      if (move) move();
      else now.onPress(key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [waiting]);

  let foot: ReactNode = null;
  if (selected || (waiting && !ids.length)) {
    foot = (
      <>
        <EntryLine unit={selected ? GOLF_WORD.hole(unit.label) : ""} who={selected ? nameOf(selected) : ""} right={waiting && <span role="status" className="type-sub text-quiet">{waiting.says}</span>} />
        <GolfKeypad onPress={onPress} chosen={selected ? (values[selected][unit.label] ?? null) : null} inert={!!waiting} />
      </>
    );
  } else if (mine.length && nextHole) foot = <Button size="full" className="mx-3 lg:mx-0" disabled={!!waiting} onClick={nextHole}>{GOLF_WORD.nextHole}</Button>;

  return (
    <div className="mx-auto flex min-h-0 w-full flex-1 flex-col gap-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:max-w-[1040px] lg:flex-row lg:items-start lg:justify-center lg:gap-10 lg:pt-6">
      <div className="flex w-full flex-1 flex-col lg:max-w-[560px]">
        <HoleStrip hole={waiting && !ids.length ? "" : GOLF_WORD.hole(unit.label)} about={holeWords(unit)} onBack={waiting ? undefined : back} onNext={waiting ? undefined : onward} onCard={waiting ? undefined : sheet?.onOpen} />
        {/* How many holes isn't known yet. */}
        {waiting ? <span className="h-1 shrink-0" /> : <HoleSegments at={at} done={units.map((u) => nextEmpty(ids, values, u.label) === null)} />}
        {ids.length > 0 && (
          <ul className="mx-3 mt-2.5 shrink-0 overflow-hidden rounded-xl border-[1.5px] border-line bg-card">
            {game.players.map((p) => {
              const score = values[p.id][unit.label] ?? null;
              const { total, thru } = totals.get(p.id)!;
              const about = [...(thru ? [GOLF_LINE_WORD.thru(thru)] : []), ...(card.pips[p.id]?.has(unit.label) ? [GOLF_WORD.getsAStroke] : [])].join(" \u00b7 ");
              const failed = unsaved?.status[keyOf(p.id, unit.label)] === "error";
              return (
                <GolfPlayerRow
                  key={p.id}
                  face={{ name: p.name, mark: p.mark, photo: p.avatarUrl }}
                  about={about || undefined}
                  total={waiting ? null : total}
                  score={score}
                  par={unit.par}
                  on={selected === p.id}
                  unsaved={failed}
                  label={`${p.name}, ${GOLF_WORD.hole(unit.label)}: ${score ?? "empty"}${failed ? ", not saved" : ""}`}
                  onPick={mine.includes(p.id) && !waiting ? () => choose(p.id) : undefined}
                />
              );
            })}
          </ul>
        )}
        <div className="flex flex-col gap-2 px-3 pt-2 empty:hidden">
          <EntryNotices
            unsaved={unsaved}
            onRetry={onRetry}
            newer={newer}
            tell={(r) => mayScore(r.unitId) && !(selected === r.unitId && r.label === unit.label)}
            nameOf={nameOf}
            unitOf={GOLF_WORD.hole}
          />
        </div>
      </div>
      {foot && <div className="flex w-full shrink-0 flex-col gap-2 lg:w-[366px] lg:pt-3">{foot}</div>}
      {sheet?.open && (
        <GolfScorecard
          game={game}
          courseName={courseName}
          card={saved}
          at={unit.label}
          unsaved={(playerId, hole) => unsaved?.status[keyOf(playerId, hole)] === "error"}
          onClose={sheet.onClose}
          onPick={(hole, playerId) => {
            goTo(units.findIndex((u) => u.label === hole), playerId);
            sheet.onClose();
          }}
        />
      )}
    </div>
  );
}
