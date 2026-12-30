"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/parts/Button";
import { Choice } from "@/components/parts/Choice";
import { CourseRow } from "@/components/parts/CourseRow";
import { GamePicker } from "@/components/parts/GamePicker";
import { NameInPlace } from "@/components/parts/NameInPlace";
import { BottomSheet, LayerPanel } from "@/components/parts/Overlay";
import type { PickableFace } from "@/components/parts/PersonFace";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { StepHeader } from "@/components/parts/StepHeader";
import { closeOverlay, stepBack, stepOverlay } from "@/hooks/useOverlay";
import { useAuthUser } from "@/lib/auth-context";
import { CATEGORY_ART } from "@/lib/gameArt";
import type { CrewFit } from "@/lib/gameCrew";
import { addGolfer, courseAbout, golfersFit, golfSetup, golfSoFar, hasOptions, newGolfDraft, toggleGolfer, type GolfDraft } from "@/lib/golfDraft";
import { MOST_GOLFERS } from "@/lib/golf";
import { startedItem, type HomeItem } from "@/lib/home";
import { moveDraft } from "@/lib/startDraft";
import { trpc } from "@/lib/trpc-client";
import { COURSE_WORD, golfersHint, GOLF_PLAYERS_WORD, GOLF_WORD, PLAYERS_WORD, START_WORD, startWords } from "@/lib/vocabulary";
import { Handicaps, Options, Ways } from "./GolfOptions";
import { rememberCrew } from "./lastCrew";
import { golfStep, NO_CREW, START, type GolfStep } from "./paths";
import { PickCourse } from "./PickCourse";
import { asksCrew, StartCrew } from "./StartCrew";
import { cancelStart, draftKey, dropDraft, keepDraft, readDraft } from "./startDrafts";
import type { OnStarted } from "./StartLayer";
import { useTable, type Table } from "./useTable";

const STEP_NAME: Record<Exclude<GolfStep, "crew">, string> = { how: GOLF_WORD.how, course: GOLF_WORD.how, who: PLAYERS_WORD.who, options: GOLF_WORD.options, handicaps: GOLF_WORD.options };
const close = () => closeOverlay();

/** + Start's steps for golf: How to score, Who's playing and Round options. `crewId` is `NO_CREW` for none. */
export function GolfStart({ on, crewId, onStarted }: { on: GolfStep; crewId: string; onStarted: OnStarted }) {
  const user = useAuthUser();
  const table = useTable(crewId);
  if (!table) {
    return <LayerPanel label={STEP_NAME[on === "crew" ? "who" : on]} onClose={close} band={<div className="h-[134px]" />} buttons={<Button kind="outline" size="full" className="flex-1" onClick={() => cancelStart(user?.id)}>{START_WORD.cancel}</Button>} />;
  }
  return <Steps key={crewId} on={on} crewId={crewId} {...table} onStarted={onStarted} />;
}

function Steps({ on, crewId, crew, faces, me, onStarted }: Table & { on: GolfStep; crewId: string; onStarted: OnStarted }) {
  const key = draftKey(me.id, "golf", crewId);
  // One kept from before a new version may be short of something.
  const [draft, setDraft] = useState<GolfDraft>(() => ({ ...newGolfDraft(crypto.randomUUID(), crew ? { personId: crew.myPersonId } : me), ...readDraft<GolfDraft>(key) }));
  const change = (next: GolfDraft) => {
    setDraft(next);
    keepDraft(key, next);
  };
  /** The crew it starts in, and whether one is made from it once it's there. */
  const [into, setInto] = useState<{ crew: HomeItem["crew"]; newCrew: boolean }>({ crew, newCrew: false });
  const start = trpc.play.start.useMutation({
    onSuccess: (_, sent) => {
      dropDraft(key);
      onStarted(startedItem(sent, seated.map((f) => f.name), into.crew), into.newCrew);
    },
  });
  const busy = start.isPending || start.isSuccess;
  const crewIds = (faces ?? []).map((f) => f.id);
  const names: PickableFace[] = draft.names.map((n) => ({ ...n, plain: !n.isMe }));
  const all = [...(faces ?? []), ...names];
  const seated = draft.picked.flatMap((id) => all.find((f) => f.id === id) ?? []);
  const lead = crew ? crew.myPersonId : (draft.names.find((n) => n.isMe)?.id ?? null);
  // Someone picked before who has left the crew isn't playing.
  const playing = { ...draft, picked: seated.map((f) => f.id) };
  const ready = golfersFit(draft.format, seated.length);
  /** In the crew it was set up for, or in the one picked at Start: null is none. */
  const begin = (to?: CrewFit | null, thenCrew = false) => {
    setInto({ crew: to === undefined ? crew : to, newCrew: thenCrew });
    // Asked at Start, the answer is the next game's too. A new crew is once it's made.
    if (to !== undefined && !thenCrew) rememberCrew(me.id, to?.id ?? NO_CREW);
    const newId = () => crypto.randomUUID();
    const setup = !crew || to === undefined
      ? golfSetup(playing, crewIds, lead, newId)
      : golfSetup(moveDraft(playing, crew.myPersonId, to ? { personId: to.myPersonId } : me, to?.seats ?? []), to ? [to.myPersonId, ...to.seats.flatMap((s) => s.personId ?? [])] : [], to ? to.myPersonId : me.id, newId);
    start.mutate({ gameId: draft.gameId, crewId: to === undefined ? (crew?.id ?? null) : (to?.id ?? null), gameTypeId: draft.format, setup });
  };
  const go = (step: GolfStep) => stepOverlay(golfStep(step, crew?.id ?? null));

  const asks = ready && asksCrew(playing, { crew, faces });
  const last = hasOptions(draft) ? "options" : "who";
  /** Start itself, or the question before it. */
  const orAsk = () => (asks ? go("crew") : begin());
  const step = on === "course" ? "how" : on === "handicaps" ? "options" : on === "crew" ? last : on;
  // Come to by its address, with nothing to ask.
  const nothingToAsk = on === "crew" && !asks;
  useEffect(() => {
    if (nothingToAsk) stepBack(golfStep(last, crew?.id ?? null));
  }, [nothingToAsk, last, crew?.id]);
  // A step this round hasn't got, come to by its address: nothing to choose, or the wrong number playing.
  const lost = step === "options" && (!hasOptions(draft) || !ready);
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
      onward: !seated.length ? startWords(0, 1) : hasOptions(draft) ? GOLF_WORD.next : GOLF_WORD.start,
      ready,
      onNext: hasOptions(draft) ? () => go("options") : orAsk,
      body: (
        <GamePicker
          crew={faces}
          names={names}
          picked={draft.picked}
          full={draft.picked.length >= MOST_GOLFERS}
          hints={{ ...GOLF_PLAYERS_WORD, crewHint: golfersHint(draft.format), ...(draft.format !== "gtt_stroke_play" && { everyoneHint: golfersHint(draft.format) }) }}
          onToggle={(id) => change(toggleGolfer(draft, id))}
          onAddName={(name) => change(addGolfer(draft, crypto.randomUUID(), name))}
        />
      ),
    },
    options: {
      name: <span className="line-clamp-2 break-words type-step">{draft.title || GOLF_WORD.name}</span>, sub: `${golfSoFar(draft)} \u00b7 ${GOLF_WORD.playing(seated.length)}`, back: golfStep("who", crew?.id ?? null),
      onward: GOLF_WORD.start, ready: !lost, onNext: orAsk,
      body: <Options draft={playing} golfers={seated} lead={lead} onChange={change} onHandicaps={() => go("handicaps")} />,
    },
  };
  const at = screens[step];

  return (
    <>
      <LayerPanel
        key={step}
        label={STEP_NAME[on === "crew" ? step : on]}
        // Once Start is tapped there is a game on its way.
        onClose={() => !busy && close()}
        band={<StepHeader step={STEP_NAME[on === "crew" ? step : on]} crew={crew} art={CATEGORY_ART.golf} name={at.name} sub={at.sub} sees={step === "who"} onBack={busy ? undefined : () => stepBack(at.back)} />}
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
      {on === "crew" && asks && <StartCrew draft={playing} playing={!!crew && playing.picked.includes(crew.myPersonId)} start={GOLF_WORD.start} busy={busy} onStart={begin} onClose={() => stepBack(golfStep(last, crew?.id ?? null))} />}
      {on === "handicaps" && !lost && (
        <BottomSheet title={GOLF_WORD.handicaps} onClose={() => stepBack(golfStep("options", crew?.id ?? null))}>
          <Handicaps draft={draft} golfers={seated} onChange={change} />
        </BottomSheet>
      )}
    </>
  );
}

function How({ draft, onChange, onCourse }: { draft: GolfDraft; onChange: (next: GolfDraft) => void; onCourse: () => void }) {
  return (
    <div className="flex flex-col gap-[18px]">
      <section className="flex flex-col gap-2">
        <SectionLabel>{GOLF_WORD.ways}</SectionLabel>
        <Ways format={draft.format} onPick={(format) => onChange({ ...draft, format })} />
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
