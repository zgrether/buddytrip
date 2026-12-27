"use client";

import { ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CoursePicker } from "@/components/games/course/CoursePicker";
import { Avatar } from "@/components/parts/Avatar";
import { Button } from "@/components/parts/Button";
import { Choice } from "@/components/parts/Choice";
import { ChoiceRow } from "@/components/parts/ChoiceRow";
import { CourseRow } from "@/components/parts/CourseRow";
import { GamePicker } from "@/components/parts/GamePicker";
import { NameInPlace } from "@/components/parts/NameInPlace";
import { BottomSheet, LayerPanel } from "@/components/parts/Overlay";
import type { PickableFace } from "@/components/parts/PersonFace";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { StepHeader } from "@/components/parts/StepHeader";
import { Stepper } from "@/components/parts/Stepper";
import { closeOverlay, stepBack, stepOverlay } from "@/hooks/useOverlay";
import { useAuthUser } from "@/lib/auth-context";
import type { CourseSnapshotInput } from "@/lib/courseSnapshot";
import { CATEGORY_ART } from "@/lib/gameArt";
import { addGolfer, courseAbout, golfSetup, golfSoFar, GOLF_TYPE, newGolfDraft, toggleGolfer, withCourse, withoutCourse, type GolfDraft } from "@/lib/golfDraft";
import { MAX_STROKES, strokeHint } from "@/lib/handicap";
import { holesOf, strokeIndexOf } from "@/lib/strokePlayConfig";
import { trpc } from "@/lib/trpc-client";
import { COURSE_WORD, GOLF_PLAYERS_WORD, GOLF_WORD, PLAYERS_WORD, START_WORD, startWords } from "@/lib/vocabulary";
import { golfStep, START, type GolfStep } from "./paths";
import { cancelStart, draftKey, dropDraft, keepDraft, readDraft } from "./startDrafts";
import { useTable, type Table } from "./useTable";

const STEP_NAME: Record<GolfStep, string> = { how: GOLF_WORD.how, course: GOLF_WORD.how, who: PLAYERS_WORD.who, options: GOLF_WORD.options, handicaps: GOLF_WORD.options };
const close = () => closeOverlay();

/** + Start's steps for golf: How to score, Who's playing and Round options. `crewId` is `NO_CREW` for none. */
export function GolfStart({ on, crewId, onStarted }: { on: GolfStep; crewId: string; onStarted: (gameId: string) => void }) {
  const user = useAuthUser();
  const table = useTable(crewId);
  if (!table) {
    return <LayerPanel label={STEP_NAME[on]} onClose={close} band={<div className="h-[134px]" />} buttons={<Button kind="outline" size="full" className="flex-1" onClick={() => cancelStart(user?.id)}>{START_WORD.cancel}</Button>} />;
  }
  return <Steps key={crewId} on={on} crewId={crewId} {...table} onStarted={onStarted} />;
}

function Steps({ on, crewId, crew, faces, me, onStarted }: Table & { on: GolfStep; crewId: string; onStarted: (gameId: string) => void }) {
  const key = draftKey(me.id, "golf", crewId);
  const [draft, setDraft] = useState(() => readDraft<GolfDraft>(key) ?? newGolfDraft(crypto.randomUUID(), crew ? { personId: crew.myPersonId } : me));
  const change = (next: GolfDraft) => {
    setDraft(next);
    keepDraft(key, next);
  };
  const start = trpc.play.start.useMutation({
    onSuccess: ({ id }) => {
      dropDraft(key);
      onStarted(id);
    },
  });
  const busy = start.isPending || start.isSuccess;
  const crewIds = (faces ?? []).map((f) => f.id);
  const names: PickableFace[] = draft.names.map((n) => ({ ...n, plain: !n.isMe }));
  const all = [...(faces ?? []), ...names];
  const seated = draft.picked.flatMap((id) => all.find((f) => f.id === id) ?? []);
  const begin = () => start.mutate({ gameId: draft.gameId, crewId: crew?.id ?? null, gameTypeId: GOLF_TYPE, setup: golfSetup(draft, crewIds, () => crypto.randomUUID()) });
  const go = (step: GolfStep) => stepOverlay(golfStep(step, crew?.id ?? null));

  const step = on === "course" ? "how" : on === "handicaps" ? "options" : on;
  // A step this round hasn't got, come to by its address: no course, no options.
  const lost = step === "options" && (!draft.course || !seated.length);
  useEffect(() => {
    if (lost) stepBack(golfStep("who", crew?.id ?? null));
  }, [lost, crew?.id]);

  const screens: Record<typeof step, { name: ReactNode; sub: string; back: string; onward: string; ready: boolean; onNext: () => void; body: ReactNode }> = {
    how: {
      name: <span className="type-step">{GOLF_WORD.name}</span>, sub: GOLF_WORD.upTo, back: START, onward: GOLF_WORD.next, ready: true, onNext: () => go("who"),
      body: <How draft={draft} onChange={change} onCourse={() => go("course")} />,
    },
    who: {
      name: <NameInPlace value={draft.title} fallback={GOLF_WORD.name} label={START_WORD.gameName} look="type-step" onChange={(title) => change({ ...draft, title })} />,
      sub: golfSoFar(draft),
      back: golfStep("how", crew?.id ?? null),
      onward: !seated.length ? startWords(0, 1) : draft.course ? GOLF_WORD.next : GOLF_WORD.start,
      ready: seated.length > 0,
      onNext: draft.course ? () => go("options") : begin,
      body: (
        <GamePicker
          crew={faces}
          names={names}
          picked={draft.picked}
          hints={GOLF_PLAYERS_WORD}
          onToggle={(id) => change(toggleGolfer(draft, id))}
          onAddName={(name) => change(addGolfer(draft, crypto.randomUUID(), name))}
        />
      ),
    },
    options: {
      name: <span className="line-clamp-2 break-words type-step">{draft.title || GOLF_WORD.name}</span>, sub: `${golfSoFar(draft)} \u00b7 ${GOLF_WORD.playing(seated.length)}`, back: golfStep("who", crew?.id ?? null),
      onward: GOLF_WORD.start, ready: !lost, onNext: begin,
      body: <Options draft={draft} golfers={seated} onChange={change} onHandicaps={() => go("handicaps")} />,
    },
  };
  const at = screens[step];

  return (
    <>
      <LayerPanel
        key={step}
        label={STEP_NAME[on]}
        // Once Start is tapped there is a game on its way.
        onClose={() => !busy && close()}
        band={<StepHeader step={STEP_NAME[on]} crew={crew} art={CATEGORY_ART.golf} name={at.name} sub={at.sub} onBack={busy ? undefined : () => stepBack(at.back)} />}
        buttons={
          <>
            <Button kind="outline" size="full" className="flex-1" disabled={busy} onClick={() => cancelStart(me.id)}>{START_WORD.cancel}</Button>
            <Button size="full" className="flex-1 whitespace-nowrap" disabled={!at.ready || busy} onClick={at.onNext}>{at.onward}</Button>
          </>
        }
      >
        {at.body}
      </LayerPanel>
      {on === "course" && <PickCourse draft={draft} onChange={change} onDone={() => stepBack(golfStep("how", crew?.id ?? null))} />}
      {on === "handicaps" && !lost && <Handicaps draft={draft} golfers={seated} onChange={change} onClose={() => stepBack(golfStep("options", crew?.id ?? null))} />}
    </>
  );
}

function How({ draft, onChange, onCourse }: { draft: GolfDraft; onChange: (next: GolfDraft) => void; onCourse: () => void }) {
  return (
    <div className="flex flex-col gap-[18px]">
      <section className="flex flex-col gap-2">
        <SectionLabel>{GOLF_WORD.ways}</SectionLabel>
        <div role="radiogroup" aria-label={GOLF_WORD.ways}>
          <ChoiceRow title={GOLF_WORD.strokePlay} sub={GOLF_WORD.strokePlayAbout} on onPick={() => {}} />
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <SectionLabel>{COURSE_WORD.title}</SectionLabel>
        <CourseRow course={draft.course && { name: draft.course.name, about: courseAbout(draft.course) }} onOpen={onCourse} />
        {!draft.course && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="type-sub text-quiet">{COURSE_WORD.without}</span>
            <div role="radiogroup" aria-label={COURSE_WORD.without} className="flex gap-1.5">
              {([9, 18] as const).map((holes) => <Choice key={holes} label={COURSE_WORD.holes(holes)} on={draft.holes === holes} onPick={() => onChange({ ...draft, holes })} />)}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

/** v1's course picker, over the step until Phase 4 builds the course library. A dialog of its own, so Escape closes it and not + Start. */
function PickCourse({ draft, onChange, onDone }: { draft: GolfDraft; onChange: (next: GolfDraft) => void; onDone: () => void }) {
  const utils = trpc.useUtils();
  const [wrong, setWrong] = useState<string | null>(null);
  const leave = useRef(onDone);
  useEffect(() => {
    leave.current = onDone;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && leave.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const apply = async (picked: { id: string; name: string; teeName?: string }) => {
    try {
      const next = withCourse(draft, picked, (await utils.courses.getById.fetch({ courseId: picked.id })) as unknown as CourseSnapshotInput);
      if (!next) return setWrong(COURSE_WORD.badIndex);
      onChange(next);
      onDone();
    } catch {
      setWrong(COURSE_WORD.failed);
    }
  };
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={COURSE_WORD.pick}>
      <CoursePicker
        onApply={(picked) => void apply(picked)}
        onClose={onDone}
        onNone={draft.course ? () => {
          onChange(withoutCourse(draft));
          onDone();
        } : undefined}
      />
      {wrong && (
        <p role="alert" className="fixed inset-x-4 bottom-6 z-50 mx-auto max-w-[480px] rounded-xl border-[1.5px] border-danger-line bg-danger-wash px-3.5 py-3 type-body-strong text-danger-text">{wrong}</p>
      )}
    </div>,
    document.body,
  );
}

function Options({ draft, golfers, onChange, onHandicaps }: { draft: GolfDraft; golfers: PickableFace[]; onChange: (next: GolfDraft) => void; onHandicaps: () => void }) {
  const given = golfers.filter((g) => draft.strokes?.[g.id]).map((g) => `${g.name} ${draft.strokes![g.id]}`);
  return (
    <div className="flex flex-col gap-[18px]">
      <section className="flex flex-col gap-2">
        <SectionLabel>{GOLF_WORD.scoring}</SectionLabel>
        <div role="radiogroup" aria-label={GOLF_WORD.scoring} className="flex gap-1.5">
          {([false, true] as const).map((stableford) => <Choice key={String(stableford)} label={stableford ? GOLF_WORD.stableford : GOLF_WORD.traditional} on={draft.stableford === stableford} onPick={() => onChange({ ...draft, stableford })} />)}
        </div>
      </section>
      <button type="button" onClick={onHandicaps} className="flex min-h-13 w-full cursor-pointer items-center gap-2.5 rounded-xl border-[1.5px] border-line bg-card px-3.5 text-left">
        <span className="shrink-0 type-row-title">{GOLF_WORD.handicaps}</span>
        <span className="min-w-0 flex-1 truncate text-right type-sub text-quiet">{given.join(" \u00b7 ") || GOLF_WORD.noHandicaps}</span>
        <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-quiet" />
      </button>
    </div>
  );
}

/** Each player's strokes, and the holes they fall on. */
function Handicaps({ draft, golfers, onChange, onClose }: { draft: GolfDraft; golfers: PickableFace[]; onChange: (next: GolfDraft) => void; onClose: () => void }) {
  const holes = holesOf(draft.course?.schema);
  return (
    <BottomSheet title={GOLF_WORD.handicaps} onClose={onClose}>
      <ul className="shrink-0 overflow-hidden rounded-xl border-[1.5px] border-line bg-card">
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
    </BottomSheet>
  );
}
