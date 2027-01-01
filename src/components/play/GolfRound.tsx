"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/parts/Button";
import { EntryLine } from "@/components/parts/EntryLine";
import { RoundInCard } from "@/components/parts/FinishCard";
import { GolfPlayerRow } from "@/components/parts/GolfPlayerRow";
import { HoleSegments, HoleStrip } from "@/components/parts/HoleStrip";
import { GolfKeypad } from "@/components/parts/Keypad";
import { MatchCard } from "@/components/parts/MatchCard";
import type { PickableFace } from "@/components/parts/PersonFace";
import { OutcomeRow, SideScoreRow } from "@/components/parts/SideRow";
import { SignedOutSlot } from "@/components/parts/SignedOutCard";
import { SkinsLine } from "@/components/parts/SkinsLine";
import { useHoleEntry } from "@/hooks/useHoleEntry";
import { cellKey, sameEntry, type EntryKind, type EntryValue } from "@/lib/entryOrder";
import { entersItself } from "@/lib/enterKey";
import { gameLockState } from "@/lib/gameLifecycle";
import { golfFinish, matchWords, roundIsIn, sidesOf, skinsHole, strokeTotals } from "@/lib/golf";
import { goesRound, holeAfter, holeInPlay, nextEmpty, nextFixed, pressGolf, roundEntry, withTapped, type GolfKey } from "@/lib/golfEntry";
import { matchStates, skinsTallies, type GamePlayer, type PlayedGame } from "@/lib/playedGame";
import { FINISHED_WORD, finishWord, GOLF_LINE_WORD, GOLF_WORD, holeWords, MATCH_LEVEL_WORD } from "@/lib/vocabulary";
import { EntryNotices, type EntryNoticesProps } from "./EntryNotices";
import { Correcting, SaveButtons } from "./Finished";
import { GolfScorecard } from "./GolfScorecard";
import type { Canceling } from "./useCancel";

const FROM_KEYBOARD: Record<string, GolfKey> = { "0": "10+", "+": "+1", "-": "-1", Enter: "next", Backspace: "back" };
const WINNERS = ["side_a", "halved", "side_b"] as const;
export const faceOf = (p: GamePlayer): PickableFace => ({ id: p.id, name: p.name, mark: p.mark, photo: p.avatarUrl });
const LIST = "mx-3 mt-2.5 rounded-xl border-[1.5px] border-line bg-card";
/** Where the players scroll, two of them always show. */
const SCROLLS = "min-h-[123px] overflow-y-auto overscroll-contain";

export interface GolfRoundProps extends Pick<EntryNoticesProps, "unsaved" | "onRetry" | "newer"> {
  /** With this phone's own entries on it. */
  game: PlayedGame;
  courseName?: string | null;
  /** Whose scores this person may enter, or which match's or skins group's holes. Nobody's once it's finished. */
  mayScore: (unitId: string) => boolean;
  onEnter: (cell: { kind: EntryKind; unitId: string; label: string }, value: EntryValue | null) => void;
  /** Something is open over it. */
  covered?: boolean;
  /** The scorecard: whether it's open, and its way in and out. */
  card?: { open: boolean; onOpen: () => void; onClose: () => void };
  /** For whoever may finish it: on a card in place of Next hole once the round is in, and always while a finished one is put right. */
  onFinish?: () => void;
  /** Put a finished one's scores back as they were. */
  cancel?: Canceling;
  /** Above the round. */
  top?: ReactNode;
  /** Drawn from what was known before the game was read, which may be nothing. Nothing can be entered yet. */
  waiting?: { says: string | null };
}

/** A round of golf, a hole at a time: stroke play, match play and skins (GAME_LOOP.md section 5a). */
export function GolfRound({ game: held, courseName = null, mayScore, onEnter, covered = false, card: sheet, onFinish, cancel, top, unsaved, onRetry, newer, waiting }: GolfRoundProps) {
  const saved = roundEntry(held);
  const { kind, ids } = saved;
  const mine = ids.filter(mayScore);
  const entry = useHoleEntry({
    covered,
    send: (unitId, label, value) => !sameEntry(value, saved.values[unitId]?.[label]) && onEnter({ kind, unitId, label }, value),
  });
  const game = withTapped(held, kind, entry.tapped.hole, entry.tapped.values);
  const { values, entered, card } = roundEntry(game);
  const { units } = card;
  const keypad = kind === "score";
  const isIn = roundIsIn(game);
  const { isCorrecting: correcting } = gameLockState(held);
  /** A question has the keypad's place, and nothing is entered until it's answered. */
  const asking = cancel?.asking;
  const still = !!waiting || !!asking;
  /** Not even how many holes there are. */
  const blank = !!waiting && !held.scorecardSchema;

  const [at, setAt] = useState(() => {
    // A match won early opens on the hole it was won, and not on one that no longer counts.
    const won = isIn && matchStates(game).get(game.matches[0]?.id);
    const playing = holeInPlay(units, mine.length ? mine : ids, values, entered);
    return won && won.closed ? Math.max(0, playing - (nextEmpty(ids, values, units[playing].label) === null ? 0 : 1)) : playing;
  });
  const unit = units[at];
  const [chosen, choose] = useState<string | null>(() => nextEmpty(mine, values, unit.label));
  /** Whether the hole was full when the player was chosen: an old score is being fixed. */
  const [fixing, setFixing] = useState(false);
  const pick = (hole: number, unitId: string) => {
    setFixing(nextEmpty(mine, values, units[hole].label) === null);
    choose(unitId);
  };
  const selected = keypad && chosen !== null && mine.includes(chosen) ? chosen : null;
  const sides = game.gameTypeId === "gtt_match_play" ? sidesOf(game, game.matches[0]) : null;
  const nameOf = (id: string) => (sides?.find((s) => s.id === id)?.players ?? game.players.filter((p) => p.id === id)).map((p) => p.name).join(" & ");
  const failed = (unitId: string) => unsaved?.status[cellKey({ kind, unitId, label: unit.label })] === "error";
  const strokeAt = (id: string) => (card.pips[id]?.has(unit.label) ? GOLF_WORD.getsAStroke : undefined);
  const labelFor = (id: string) => `${nameOf(id)}, ${GOLF_WORD.hole(unit.label)}: ${values[id]?.[unit.label] ?? "empty"}${failed(id) ? ", not saved" : ""}`;

  const goTo = (hole: number, unitId?: string) => {
    entry.sendAll();
    setAt(hole);
    const to = unitId && mine.includes(unitId) ? unitId : nextEmpty(mine, values, units[hole].label);
    if (to) pick(hole, to);
    else choose(null);
  };
  const onward = at < units.length - 1 ? () => goTo(at + 1) : undefined;
  // A round that began on 10 has the front nine to come.
  const nextHole = onward ?? (goesRound(units, mine, values, entered) ? () => goTo(0) : undefined);
  const back = at > 0 ? () => goTo(at - 1) : undefined;

  /**
   * Next's player on this hole, or once everyone is in on it, its hole. While the only one still empty is the one being
   * scored, that's them again: a double tap on the player before can't leave the hole (Zach, 29 Dec).
   */
  const nextUp = nextEmpty(mine, values, unit.label, selected);
  const ahead = selected && nextUp === null && !correcting && !isIn ? holeAfter(units, mine, values, entered, at, fixing) : null;

  /** The round is over or all in, and an old score is being fixed. */
  const fixed = selected && (correcting || (isIn && fixing)) ? nextFixed(units, mine, values, at, selected, correcting) : undefined;

  const onPress = (key: GolfKey) => {
    if (!selected) return;
    if (key === "next" && fixed !== undefined) return fixed && fixed.at !== at ? goTo(fixed.at, fixed.id) : choose(fixed?.id ?? null);
    if (key === "next") return ahead === null ? choose(nextUp) : goTo(ahead);
    entry.tap(selected, unit.label, pressGolf((values[selected][unit.label] as number | undefined) ?? null, key));
  };

  const latest = useRef({ onPress, back, onward, selected });
  useEffect(() => {
    latest.current = { onPress, back, onward, selected };
  });
  useEffect(() => {
    if (still) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("[role=dialog]")) return;
      const on = e.target as HTMLElement;
      if (on.closest?.("input, textarea, select") || (e.key === "Enter" && entersItself(on))) return;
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
  }, [still]);

  const [only] = ids;
  /** The rows of a hole that has a winner. Tapped again, the chosen one is cleared. */
  const outcome = (unitId: string, value: EntryValue) => {
    const now = values[unitId]?.[unit.label];
    const on = sameEntry(now, value);
    return {
      chosen: on,
      dim: now !== undefined && !on,
      unsaved: on && failed(unitId),
      onPick: mine.includes(unitId) && !still ? () => entry.tap(unitId, unit.label, on ? null : value) : undefined,
    };
  };
  const rows = (): ReactNode => {
    if (sides && kind === "hole") {
      return (
        <div className="flex shrink-0 flex-col gap-2 px-3 pt-3">
          <p className="px-1 type-body text-quiet">{GOLF_WORD.whoWon(unit.label)}</p>
          {WINNERS.map((result) => {
            const side = result === "halved" ? null : sides[result === "side_a" ? 0 : 1];
            const gets = side && roundStrokes(game, side.id, unit.label) ? GOLF_WORD.getsAStroke : undefined;
            return <OutcomeRow key={result} tall faces={side?.players.map(faceOf)} nobody={MATCH_LEVEL_WORD.halved} right={gets} {...outcome(only, result)} />;
          })}
        </div>
      );
    }
    if (sides) {
      return (
        <ul ref={players} className={`${LIST} ${fits ? SCROLLS : "shrink-0 overflow-hidden"}`}>
          {sides.map((s) => (
            <SideScoreRow
              key={s.id} faces={s.players.map(faceOf)} about={strokeAt(s.id)} score={(values[s.id][unit.label] as number | undefined) ?? null} par={unit.par}
              on={selected === s.id} unsaved={failed(s.id)} label={labelFor(s.id)} onPick={mine.includes(s.id) && !still ? () => pick(at, s.id) : undefined}
            />
          ))}
        </ul>
      );
    }
    if (kind === "skin") {
      if (!only) return null;
      const { skinsBy } = skinsTallies(game)[only];
      return (
        <div className="flex shrink-0 flex-col gap-2 px-3 pt-3">
          <SkinsLine {...skinsHole(game, only, Number(unit.label))} />
          {game.players.filter((p) => p.groupId === only).map((p) => (
            <OutcomeRow key={p.id} faces={[faceOf(p)]} right={blank ? undefined : GOLF_LINE_WORD.skins(skinsBy[p.id] ?? 0)} {...outcome(only, { result: "won", winnerId: p.id })} />
          ))}
          <OutcomeRow nobody={GOLF_WORD.tied} {...outcome(only, { result: "tied", winnerId: null })} />
        </div>
      );
    }
    if (!ids.length || game.gameTypeId !== "gtt_stroke_play") return null;
    const totals = strokeTotals(game, card);
    return (
      <ul ref={players} className={`${LIST} ${fits ? SCROLLS : "shrink-0 overflow-hidden"}`}>
        {game.players.map((p) => {
          const { total, thru } = totals.get(p.id)!;
          const about = [...(thru ? [GOLF_LINE_WORD.thru(thru)] : []), strokeAt(p.id)].filter(Boolean).join(" \u00b7 ");
          return (
            <GolfPlayerRow
              key={p.id} face={{ name: p.name, mark: p.mark, photo: p.avatarUrl }} about={about || undefined} total={blank ? null : total}
              score={(values[p.id][unit.label] as number | undefined) ?? null} par={unit.par} on={selected === p.id} unsaved={failed(p.id)} label={labelFor(p.id)}
              onPick={mine.includes(p.id) && !still ? () => pick(at, p.id) : undefined}
            />
          );
        })}
      </ul>
    );
  };

  // On a short phone the players scroll, so Next and Save scoring changes stay on the screen (Zach, 29 Dec).
  const fits = correcting && !!selected && mine.length > 1 && !asking;
  const players = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = players.current;
    if (!fits || !list) return;
    const show = () => {
      list.querySelector("[aria-pressed=true]")?.closest("li")?.scrollIntoView({ block: "nearest" });
    };
    show();
    const watch = new ResizeObserver(show);
    watch.observe(list);
    return () => watch.disconnect();
  }, [fits, selected, at]);

  const wide = "mx-3 lg:mx-0";
  const finish = () => {
    entry.sendAll();
    onFinish?.();
  };
  const result = correcting && !waiting ? golfFinish(game, null) : null;
  const done = mine.length > 0 && nextEmpty(mine, values, unit.label) === null;
  let foot: ReactNode = null;
  if (asking) foot = null;
  else if (selected || (blank && keypad)) {
    foot = (
      <>
        <EntryLine unit={selected ? GOLF_WORD.hole(unit.label) : ""} who={selected ? nameOf(selected) : ""} right={waiting && <span role="status" className="type-sub text-quiet">{waiting.says}</span>} />
        <GolfKeypad onPress={onPress} chosen={selected ? ((values[selected][unit.label] as number | undefined) ?? null) : null} nextHole={fixed ? fixed.at !== at : ahead !== null && ahead === (at + 1) % units.length} inert={!!waiting} />
      </>
    );
  } else if (waiting?.says) foot = <p role="status" className="text-center type-sub text-quiet">{waiting.says}</p>;
  else if (correcting || !mine.length) foot = null;
  else if (isIn && onFinish) {
    // A match can be won before every hole has a score.
    const all = units.every((u) => nextEmpty(ids, values, u.label) === null);
    foot = <><SignedOutSlot className="px-3 lg:px-0" /><RoundInCard title={all ? GOLF_WORD.thatIs(units.length) : GOLF_WORD.thatIsTheMatch} sub={keypad ? FINISHED_WORD.openHint : GOLF_WORD.changeWinner} action={finishWord(true)} onFinish={finish} inert={!!waiting} /></>;
  } else if (nextHole && (keypad || done)) foot = <Button size="full" className={wide} disabled={!!waiting} onClick={nextHole}>{GOLF_WORD.nextHole}</Button>;

  const below = asking || (correcting && onFinish && (
    <>
      {result && !result.ready && <p className="text-center type-sub text-quiet">{result.words}</p>}
      <SaveButtons onSave={result?.ready ? finish : undefined} cancel={cancel} />
    </>
  ));
  const state = sides && matchStates(game).get(game.matches[0].id);
  const fresh = units.length === 18 && at === 0 && mine.length > 0 && !waiting && !correcting && ids.every((id) => !Object.keys(values[id] ?? {}).length);
  return (
    <div className={`mx-auto flex min-h-0 w-full flex-1 flex-col gap-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:pt-6 ${keypad ? "lg:max-w-[1040px] lg:flex-row lg:items-start lg:justify-center lg:gap-10" : "lg:max-w-[650px]"}`}>
      <div className={`flex w-full flex-1 flex-col ${fits ? "min-h-0" : ""} ${keypad ? "lg:max-w-[560px]" : "lg:flex-none"}`}>
        <div className="flex shrink-0 flex-col px-3 pt-3 empty:hidden">{correcting ? <Correcting /> : top}</div>
        {sides && (
          <div className="px-3 pt-3">
            <MatchCard a={{ names: sides[0].players.map((p) => p.name) }} b={{ names: sides[1].players.map((p) => p.name) }} {...matchWords(state ?? undefined)} />
          </div>
        )}
        <HoleStrip hole={blank ? "" : GOLF_WORD.hole(unit.label)} about={holeWords(unit)} onBack={waiting ? undefined : back} onNext={waiting ? undefined : onward} onCard={waiting ? undefined : sheet?.onOpen} />
        {/* How many holes isn't known yet. */}
        {blank ? <span className="h-1 shrink-0" /> : <HoleSegments at={at} done={units.map((u) => nextEmpty(ids, values, u.label) === null)} />}
        {fresh && <button type="button" onClick={() => goTo(9)} className="min-h-11 shrink-0 cursor-pointer self-center px-4 type-chip text-pen-text">{GOLF_WORD.startOnTen}</button>}
        {rows()}
        <div className="flex shrink-0 flex-col gap-2 px-3 pt-2 empty:hidden">
          <EntryNotices
            unsaved={unsaved}
            onRetry={onRetry}
            newer={newer}
            tell={(r) => mayScore(r.unitId) && !(selected === r.unitId && r.label === unit.label)}
            nameOf={(id) => (keypad ? nameOf(id) : null)}
            textOf={keypad ? undefined : (value) => outcomeWords(game, value)}
            unitOf={GOLF_WORD.hole}
          />
        </div>
      </div>
      {(foot || below) && <div className={`flex w-full shrink-0 flex-col gap-2 ${keypad ? "lg:w-[366px] lg:pt-3" : "lg:px-3"}`}>{foot}{below && <div className="flex flex-col gap-2 px-3 lg:px-0">{below}</div>}</div>}
      {sheet?.open && (
        <GolfScorecard
          game={held}
          courseName={courseName}
          entry={saved}
          at={unit.label}
          unsaved={(unitId, hole) => unsaved?.status[cellKey({ kind, unitId, label: hole })] === "error"}
          onClose={sheet.onClose}
          onPick={(hole, unitId) => {
            goTo(units.findIndex((u) => u.label === hole), unitId);
            sheet.onClose();
          }}
        />
      )}
    </div>
  );
}

/** Whether a side of a match gets a stroke on this hole, when who won it is all that's entered. */
const roundStrokes = (game: PlayedGame, sideId: string, hole: string) => !!roundEntry({ ...game, entryMode: "score" }).card.pips[sideId]?.has(hole);

/** Who a hole went to, in a notice about it. */
function outcomeWords(game: PlayedGame, value: EntryValue): string {
  const names = (list: readonly GamePlayer[] | undefined) => list?.map((p) => p.name).join(" & ") ?? "";
  if (typeof value === "object") return value.result === "tied" ? GOLF_WORD.tied : names(game.players.filter((p) => p.id === value.winnerId));
  if (value === "halved") return MATCH_LEVEL_WORD.halved;
  return names(sidesOf(game, game.matches[0])?.[value === "side_a" ? 0 : 1].players);
}
