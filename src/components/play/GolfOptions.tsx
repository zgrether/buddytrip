"use client";

import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/components/parts/Avatar";
import { Choice } from "@/components/parts/Choice";
import { ChoiceRow } from "@/components/parts/ChoiceRow";
import type { PickableFace } from "@/components/parts/PersonFace";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { Stepper } from "@/components/parts/Stepper";
import { Switch } from "@/components/parts/Switch";
import { GOLF_FORMAT_IDS, GOLF_FORMATS, type GolfFormat } from "@/lib/golf";
import { canDouble, draftSides, type GolfDraft } from "@/lib/golfDraft";
import { MAX_STROKES, strokeHint } from "@/lib/handicap";
import { GLORIOUS_HOLES_DEFAULT, GLORIOUS_HOLES_MAX, GLORIOUS_HOLES_MIN } from "@/lib/modifiers";
import { holesOf, strokeIndexOf } from "@/lib/strokePlayConfig";
import { GOLF_WORD } from "@/lib/vocabulary";

const CARD = "rounded-xl border-[1.5px] border-line bg-card";

const Section = ({ label, children }: { label: string; children: ReactNode }) => (
  <section className="flex flex-col gap-2">
    <SectionLabel>{label}</SectionLabel>
    {children}
  </section>
);

/** The three ways to score. One that can't be played by this many is off. */
export function Ways({ format, off, onPick }: { format: GolfFormat; off?: (format: GolfFormat) => boolean; onPick: (format: GolfFormat) => void }) {
  return (
    <div role="radiogroup" aria-label={GOLF_WORD.ways} className="flex flex-col gap-2">
      {GOLF_FORMAT_IDS.filter((id) => !off?.(id)).map((id) => <ChoiceRow key={id} title={GOLF_FORMATS[id].name} sub={GOLF_FORMATS[id].about} on={format === id} onPick={() => onPick(id)} />)}
    </div>
  );
}

interface OptionsProps {
  draft: GolfDraft;
  golfers: readonly PickableFace[];
  /** Who starts the round: the first side is theirs. */
  lead: string | null;
  onChange: (next: GolfDraft) => void;
}
/** Round options, by how it's scored. `onHandicaps` opens stroke play's, where they aren't a row of their own. */
export function Options({ draft, golfers, lead, onChange, onHandicaps }: OptionsProps & { onHandicaps?: () => void }) {
  const set = (more: Partial<GolfDraft>) => onChange({ ...draft, ...more });
  const match = draft.format === "gtt_match_play";
  const given = golfers.filter((g) => draft.strokes?.[g.id]).map((g) => `${g.name} ${draft.strokes![g.id]}`);
  return (
    <div className="flex flex-col gap-[18px]">
      {match && <Sides draft={draft} golfers={golfers} lead={lead} onChange={onChange} />}
      {match && (
        <Section label={GOLF_WORD.scoring}>
          <div role="radiogroup" aria-label={GOLF_WORD.scoring} className="flex gap-1.5">
            {[false, true].map((byScore) => <Choice key={String(byScore)} label={byScore ? GOLF_WORD.byScore : GOLF_WORD.byOutcome} on={draft.byScore === byScore} onPick={() => set({ byScore })} />)}
          </div>
        </Section>
      )}
      {draft.format === "gtt_stroke_play" && draft.course && (
        <Section label={GOLF_WORD.scoring}>
          <div role="radiogroup" aria-label={GOLF_WORD.scoring} className="flex gap-1.5">
            {[false, true].map((stableford) => <Choice key={String(stableford)} label={stableford ? GOLF_WORD.stableford : GOLF_WORD.traditional} on={draft.stableford === stableford} onPick={() => set({ stableford })} />)}
          </div>
        </Section>
      )}
      {draft.format === "gtt_stroke_play" && draft.course && onHandicaps && (
        <button type="button" onClick={onHandicaps} className={`flex min-h-13 w-full cursor-pointer items-center gap-2.5 px-3.5 text-left ${CARD}`}>
          <span className="shrink-0 type-row-title">{GOLF_WORD.handicaps}</span>
          <span className="min-w-0 flex-1 truncate text-right type-sub text-quiet">{given.join(" \u00b7 ") || GOLF_WORD.noHandicaps}</span>
          <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-quiet" />
        </button>
      )}
      {match && draft.course && <Section label={GOLF_WORD.handicap}><MatchHandicap draft={draft} golfers={golfers} lead={lead} onChange={onChange} /></Section>}
      {canDouble(draft) && (
        <Section label={GOLF_WORD.extras}>
          <div className={`flex flex-col gap-3 px-3.5 py-3 ${CARD}`}>
            <div className="flex items-start gap-3">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="type-row-title">{GOLF_WORD.double}</span>
                <span className="type-sub text-quiet">{match ? GOLF_WORD.doubleMatch : GOLF_WORD.doubleSkins}</span>
              </span>
              <Switch label={GOLF_WORD.double} on={draft.double > 0} onChange={(on) => set({ double: on ? GLORIOUS_HOLES_DEFAULT : 0 })} />
            </div>
            {draft.double > 0 && (
              <div className="flex items-center justify-between gap-3">
                <span className="type-body">{GOLF_WORD.howManyDouble}</span>
                <Stepper
                  label={GOLF_WORD.howManyDouble}
                  value={draft.double}
                  less={draft.double > GLORIOUS_HOLES_MIN ? () => set({ double: draft.double - 1 }) : undefined}
                  more={draft.double < GLORIOUS_HOLES_MAX ? () => set({ double: draft.double + 1 }) : undefined}
                />
              </div>
            )}
          </div>
        </Section>
      )}
    </div>
  );
}

const namesOf = (ids: readonly string[], golfers: readonly PickableFace[]) => ids.map((id) => golfers.find((g) => g.id === id)?.name ?? "");

/** Who's against whom, and with four, the partner of whoever starts it. */
function Sides({ draft, golfers, lead, onChange }: OptionsProps) {
  const sides = draftSides(draft, lead);
  const [[first, partner]] = sides;
  const side = (ids: readonly string[], right: boolean) => (
    <span className={`flex min-w-0 flex-1 flex-col ${right ? "text-right" : ""}`}>{namesOf(ids, golfers).map((name, i) => <span key={i} className="truncate type-row-title">{name}</span>)}</span>
  );
  return (
    <Section label={GOLF_WORD.sides}>
      <div className={`flex min-h-16 items-center px-3.5 py-2 ${CARD}`}>
        {side(sides[0], true)}
        <span className="w-[60px] shrink-0 text-center type-sub text-quiet">{GOLF_WORD.versus}</span>
        {side(sides[1], false)}
      </div>
      {partner && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <span className="type-sub text-quiet">{GOLF_WORD.partner(namesOf([first], golfers)[0])}</span>
          <div role="radiogroup" aria-label={GOLF_WORD.partner(namesOf([first], golfers)[0])} className="flex flex-wrap gap-1.5">
            {draft.picked.filter((id) => id !== first).map((id) => <Choice key={id} label={namesOf([id], golfers)[0]} on={id === partner} onPick={() => onChange({ ...draft, partner: id })} />)}
          </div>
        </div>
      )}
    </Section>
  );
}

/** Which side of a match gets strokes, and how many. */
export function MatchHandicap({ draft, golfers, lead, onChange }: OptionsProps) {
  const sides = draftSides(draft, lead);
  const { given } = draft;
  const holes = holesOf(draft.course?.schema);
  const nameOf = (side: "a" | "b") => namesOf(sides[side === "a" ? 0 : 1], golfers).join(" & ");
  const give = (next: GolfDraft["given"]) => onChange({ ...draft, given: next });
  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label={GOLF_WORD.handicap} className="flex gap-1.5">
        {(["a", null, "b"] as const).map((side) => {
          const on = (given?.side ?? null) === side;
          return (
            <button key={side ?? "even"} type="button" role="radio" aria-checked={on} onClick={() => give(side && { side, strokes: given?.strokes ?? 1 })} className={`min-h-11 min-w-0 flex-1 cursor-pointer rounded-[10px] border-[1.5px] px-1.5 py-1 type-body-strong break-words ${on ? "border-pen-text bg-chosen" : "border-line bg-card"}`}>
              {side ? nameOf(side) : GOLF_WORD.even}
            </button>
          );
        })}
      </div>
      {given && (
        <div className="flex items-center justify-between gap-3 px-1">
          <span className="min-w-0 type-sub text-quiet">{nameOf(given.side)}: {strokeHint(given.strokes, holes.length, strokeIndexOf(holes))}</span>
          <Stepper
            label={`${nameOf(given.side)}, ${GOLF_WORD.handicap}`}
            value={given.strokes}
            less={given.strokes > 1 ? () => give({ ...given, strokes: given.strokes - 1 }) : undefined}
            more={given.strokes < MAX_STROKES ? () => give({ ...given, strokes: given.strokes + 1 }) : undefined}
          />
        </div>
      )}
    </div>
  );
}

/** Stroke play: each player's strokes, and the holes they fall on. */
export function Handicaps({ draft, golfers, onChange }: Omit<OptionsProps, "lead">) {
  const holes = holesOf(draft.course?.schema);
  return (
    <ul className={`shrink-0 overflow-hidden ${CARD}`}>
      {golfers.map((g) => {
        const strokes = draft.strokes?.[g.id] ?? 0;
        const set = (n: number) => () => onChange({ ...draft, strokes: { ...draft.strokes, [g.id]: n } });
        const hint = strokeHint(strokes, holes.length, strokeIndexOf(holes));
        return (
          <li key={g.id} className="flex min-h-[60px] items-center gap-2.5 border-b border-page px-3 py-1.5 last:border-b-0">
            <Avatar {...g} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate type-row-title">{g.name}</span>
              {hint && <span className="type-meta text-quiet">{hint}</span>}
            </span>
            <Stepper label={`${g.name}, ${GOLF_WORD.handicaps}`} value={strokes} less={strokes > 0 ? set(strokes - 1) : undefined} more={strokes < MAX_STROKES ? set(strokes + 1) : undefined} />
          </li>
        );
      })}
    </ul>
  );
}
