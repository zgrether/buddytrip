"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { BottomSheet } from "@/components/parts/Overlay";
import { Margin } from "@/components/parts/MatchCard";
import { ScoreMark } from "@/components/parts/ScoreMark";
import type { ScoreUnit } from "@/components/games/types";
import { deadPot, matchWords, sidesOf } from "@/lib/golf";
import type { RoundEntry } from "@/lib/golfEntry";
import { doubleHoles, matchLeads, matchStates, netEntries, skinsTallies, type PlayedGame } from "@/lib/playedGame";
import { stablefordPoints } from "@/lib/stableford";
import { teeFromSchema } from "@/lib/strokePlayConfig";
import { GOLF_LINE_WORD, GOLF_WORD, MATCH_LEVEL_WORD, SHEET_WORD, skinsWords } from "@/lib/vocabulary";

const sum = (list: (number | null | undefined)[]) => {
  const known = list.filter((n) => n != null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
};
const Chip = ({ children }: { children: ReactNode }) => <span className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-md bg-pen-text px-1 type-chip text-card">{children}</span>;
/** How far ahead a side is after a hole, and which: the one above, or `down`, the one below. */
const Lead = ({ up, down }: { up: number; down?: boolean }) => (up ? <Chip>{up}<span aria-hidden="true">{down ? "\u25BE" : "\u25B4"}</span></Chip> : <span className="type-meta text-quiet">{MATCH_LEVEL_WORD.level}</span>);
/** Around a hole that's worth double. */
const Diamond = ({ children }: { children?: ReactNode }) => (
  <span data-testid="double" className="relative inline-flex size-[26px] items-center justify-center">
    <span aria-hidden="true" className="absolute size-[18px] rotate-45 rounded-[2px] border-[1.5px] border-pen-text" />
    <span className="relative">{children}</span>
  </span>
);
const NAME = "sticky left-0 z-10 w-[84px] min-w-[84px] max-w-[84px] truncate pr-1 pl-4 text-left";
const HOLE = "w-[30px] min-w-[30px] p-0 text-center";
const SUM = "w-11 min-w-11 p-0 text-center";

/**
 * The whole round, behind the hole strip's middle (p-Golf3CardStroke, p-Golf3Card): the course's lines, then the players
 * and their scores, a match's sides and who leads after each hole, or what each hole of skins paid. It never takes a
 * score; tapping one goes to that hole.
 */
export function GolfScorecard({ game, courseName, entry: { kind, ids, card }, at, unsaved, onPick, onClose }: {
  game: PlayedGame;
  courseName: string | null;
  entry: RoundEntry;
  /** The hole on screen, by its label. */
  at: string;
  unsaved: (unitId: string, hole: string) => boolean;
  /** Undefined once the round is over: there is no hole to go to. */
  onPick?: (hole: string, unitId: string) => void;
  onClose: () => void;
}) {
  const { units, pips, rubric } = card;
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
  const showNet = kind === "score" && !rubric && ids.some((id) => pips[id]?.size);
  const marked = kind === "score" && has.par;

  const [match] = game.gameTypeId === "gtt_match_play" ? game.matches : [];
  const sides = match && sidesOf(game, match);
  const leads = match && matchLeads(game, match.id);
  const leadAt = (u: ScoreUnit) => leads?.get(Number(u.label));
  const tally = kind === "skin" ? skinsTallies(game)[ids[0]] : undefined;
  const dead = tally && deadPot(game);
  const double = doubleHoles(game);
  /** A row's name: a player's, or a side's, one under the other. */
  const sheets = (sides ?? game.players.map((p) => ({ id: p.id, players: [p] }))).map(({ id, players }) => {
    const names = players.map((p) => p.name);
    return { id, said: names.join(" & "), look: names.length > 1 ? "type-chip" : "type-body-strong", name: names.map((n, i) => <span key={i} className="block truncate">{n}</span>) };
  });
  /** What a side's or a player's row says of each hole, where who won it is all there is. */
  const outcome = (id: string, i: number): { says: (u: ScoreUnit) => string | undefined; mark: (u: ScoreUnit) => ReactNode; total: ReactNode } => {
    if (tally) {
      const won = (u: ScoreUnit) => tally.lines.find((l) => String(l.hole) === u.label && l.winnerId === id)?.pot;
      const words = (u: ScoreUnit) => (won(u) ? GOLF_LINE_WORD.skins(won(u)!) : undefined);
      return { says: words, mark: (u) => won(u) && <Chip>{won(u)}</Chip>, total: tally.skinsBy[id] ?? 0 };
    }
    const state = matchWords(match && matchStates(game).get(match.id), true);
    const mine = (u: ScoreUnit) => (leadAt(u) ?? 0) * (i ? -1 : 1);
    return {
      says: (u) => (mine(u) > 0 ? GOLF_WORD.up(mine(u)) : leadAt(u) === 0 ? MATCH_LEVEL_WORD.level : undefined),
      mark: (u) => (mine(u) > 0 ? <Lead up={mine(u)} /> : leadAt(u) === 0 && <Lead up={0} />),
      total: state.leader === (i ? "B" : "A") && <Margin text={state.status} />,
    };
  };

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
            {line("hole", GOLF_WORD.cardHole, { row: "h-9 bg-raised", name: label, cell: "type-chip" }, (u) => (double.has(Number(u.label)) ? <Diamond>{u.label}<span className="sr-only">, {GOLF_WORD.worthDouble}</span></Diamond> : u.label), (list) => (list === units ? SHEET_WORD.total : list === front ? GOLF_WORD.out : GOLF_WORD.in), GOLF_WORD.net, true)}
          </thead>
          <tbody>
            {has.yards && line("yards", tee?.name ?? GOLF_WORD.yards, { row: "h-[31px] bg-chosen", name: "type-chip", cell: "type-meta" }, (u) => u.yardage, (list) => sum(list.map((u) => u.yardage)))}
            {has.par && line("par", GOLF_WORD.par, { row: "h-[31px] bg-page", name: label, cell: "type-time" }, (u) => u.par, (list) => sum(list.map((u) => u.par)))}
            {has.index && line("index", GOLF_WORD.index, { row: "h-[31px] bg-card", name: label, cell: small }, (u) => u.strokeIndex, () => null)}
            {kind === "score" ? sheets.flatMap((p, i) => {
              const row = i % 2 ? "bg-page" : "bg-card";
              return [
                ...(leads && i === 1 ? [
                  line(
                    "lead", GOLF_WORD.lead, { row: "h-[31px] bg-raised", name: label, cell: "type-chip" },
                    (u) => leadAt(u) !== undefined && <Lead up={Math.abs(leadAt(u)!)} down={leadAt(u)! < 0} />,
                    () => null,
                  ),
                ] : []),
                line(
                  p.id, p.name, { row: `h-[41px] ${row}`, name: p.look, cell: "type-time" },
                  (u) => {
                    const score = card.values[p.id][u.label];
                    const failed = unsaved(p.id, u.label);
                    return (
                      <button
                        type="button"
                        aria-label={`${p.said}, ${GOLF_WORD.hole(u.label)}: ${score ?? "empty"}${failed ? ", not saved" : ""}`}
                        disabled={!onPick}
                        onClick={() => onPick?.(u.label, p.id)}
                        className={`relative flex h-10 w-full cursor-pointer items-center justify-center disabled:cursor-default ${failed ? "text-waiting-text" : ""}`}
                      >
                        {score !== undefined && <ScoreMark score={score} par={u.par} />}
                        {pips[p.id]?.has(u.label) && <span aria-hidden="true" data-testid="stroke-dot" className="absolute top-1 right-0.5 size-1 rounded-full bg-ink" />}
                      </button>
                    );
                  },
                  (list) => sum(list.map((u) => card.values[p.id][u.label])),
                  sum(units.map((u) => net.get(`${p.id} ${u.label}`))),
                ),
                ...(rubric ? [line(`${p.id} points`, GOLF_WORD.points, { row: `h-7 ${row}`, name: label, cell: "type-chip text-quiet" }, (u) => pointsOf(p.id, u), (list) => sum(list.map((u) => pointsOf(p.id, u))))] : []),
              ];
            }) : sheets.map((p, i) => {
              const { says, mark, total } = outcome(p.id, i);
              return line(
                p.id, p.name, { row: `h-[41px] ${i % 2 ? "bg-page" : "bg-card"}`, name: p.look, cell: "type-chip" },
                (u) => {
                  const failed = unsaved(ids[0], u.label);
                  return (
                    <button
                      type="button"
                      aria-label={`${p.said}, ${GOLF_WORD.hole(u.label)}: ${says(u) ?? "empty"}${failed ? ", not saved" : ""}`}
                      disabled={!onPick}
                      onClick={() => onPick?.(u.label, ids[0])}
                      className={`flex h-10 w-full cursor-pointer items-center justify-center disabled:cursor-default ${failed ? "text-waiting-text" : ""}`}
                    >
                      {mark(u)}
                    </button>
                  );
                },
                (list) => (list === units ? total : null),
              );
            })}
            {tally && line(
              "tied", GOLF_WORD.tied, { row: "h-[31px] bg-raised", name: label, cell: "type-chip text-quiet" },
              (u) => tally.lines.find((l) => String(l.hole) === u.label)?.status === "tied" && <>&ndash;<span className="sr-only">{GOLF_WORD.tied}</span></>,
              () => null,
            )}
          </tbody>
        </table>
      </div>
      {dead && <p className="type-sub text-quiet">{skinsWords.dead(dead.hole, dead.pot)}</p>}
      {(marked || double.size > 0) && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 pt-1 type-meta text-quiet">
          {marked && ([[2, "eagle"], [3, "birdie"], [4, "par"], [5, "bogey"], [6, "double"]] as const).map(([score, name]) => (
            <span key={name} className="flex items-center gap-1.5"><span className="text-ink"><ScoreMark score={score} par={4} /></span>{GOLF_WORD.marks[name]}</span>
          ))}
          {double.size > 0 && <span className="flex items-center gap-1.5"><Diamond />{GOLF_WORD.worthDouble}</span>}
        </div>
      )}
    </BottomSheet>
  );
}
