"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/parts/Button";
import { GamePicker } from "@/components/parts/GamePicker";
import { NameInPlace } from "@/components/parts/NameInPlace";
import { LayerPanel } from "@/components/parts/Overlay";
import type { PickableFace } from "@/components/parts/PersonFace";
import { SheetPreview } from "@/components/parts/SheetPreview";
import { StepHeader } from "@/components/parts/StepHeader";
import { closeOverlay, stepBack, stepOverlay } from "@/hooks/useOverlay";
import { useAuthUser } from "@/lib/auth-context";
import type { CrewFit } from "@/lib/gameCrew";
import { startedItem, type HomeItem } from "@/lib/home";
import { rulesFor, SHEET_GAME_TYPE, sheetById, type SheetDefinition } from "@/lib/sheets/library";
import { addName, moveDraft, newDraft, playersOf, swapSeats, togglePick, type StartDraft } from "@/lib/startDraft";
import { trpc } from "@/lib/trpc-client";
import { PLAYERS_WORD, START_WORD, startWords } from "@/lib/vocabulary";
import { rememberCrew } from "./lastCrew";
import { NO_CREW, START, whoStep } from "./paths";
import { asksCrew, StartCrew } from "./StartCrew";
import type { OnStarted } from "./StartLayer";
import { useTable, type Table } from "./useTable";
import { cancelStart, draftKey, dropDraft, keepDraft, readDraft } from "./startDrafts";

/** + Start's second step: who's playing. `crewId` is `NO_CREW` for none. `ask`: Which crew? is open over it. */
export function WhoStep({ sheetId, crewId, ask, onStarted }: { sheetId: string; crewId: string; ask: boolean; onStarted: OnStarted }) {
  const user = useAuthUser();
  const sheet = sheetById(sheetId);
  const table = useTable(crewId, !!sheet);
  if (!sheet || !table) {
    return <LayerPanel label={PLAYERS_WORD.who} onClose={close} band={<div className="h-[134px]" />} buttons={<Button kind="outline" size="full" className="flex-1" onClick={() => cancelStart(user?.id)}>{START_WORD.cancel}</Button>} />;
  }
  return <Who key={crewId} sheet={sheet} ask={ask} {...table} onStarted={onStarted} />;
}

const close = () => closeOverlay();

function Who({ sheet, ask, crew, faces, me, onStarted }: Table & { sheet: SheetDefinition; ask: boolean; onStarted: OnStarted }) {
  const key = draftKey(me.id, sheet.id, crew?.id ?? NO_CREW);
  const [draft, setDraft] = useState(() => readDraft(key) ?? newDraft(crypto.randomUUID(), crew ? { personId: crew.myPersonId } : me));
  const change = (next: StartDraft) => {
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

  const names: PickableFace[] = draft.names.map((n) => ({ ...n, plain: !n.isMe }));
  const all = [...(faces ?? []), ...names];
  const seated = draft.picked.flatMap((id) => all.find((f) => f.id === id) ?? []);
  const { least, most } = rulesFor(sheet).players;
  const ready = seated.length >= least;
  const busy = start.isPending || start.isSuccess;
  /** In the crew it was set up for, or in the one picked at Start: null is none. */
  const begin = (to?: CrewFit | null, thenCrew = false) => {
    setInto({ crew: to === undefined ? crew : to, newCrew: thenCrew });
    // Asked at Start, the answer is the next game's too. A new crew is once it's made.
    if (to !== undefined && !thenCrew) rememberCrew(me.id, to?.id ?? NO_CREW);
    const d = crew && to !== undefined ? moveDraft(draft, crew.myPersonId, to ? { personId: to.myPersonId } : me, to?.seats ?? []) : draft;
    const people = to ? [to.myPersonId, ...to.seats.flatMap((s) => s.personId ?? [])] : (faces ?? []).map((f) => f.id);
    start.mutate({
      gameId: draft.gameId, crewId: to === undefined ? (crew?.id ?? null) : (to?.id ?? null), gameTypeId: SHEET_GAME_TYPE, sheet: sheet.id,
      setup: { name: draft.title.trim() || null, players: playersOf(d, people, () => crypto.randomUUID()) },
    });
  };
  const asks = ready && asksCrew(draft, { crew, faces });
  const who = whoStep(sheet.id, crew?.id ?? null);
  // Come to by its address, with nothing to ask.
  const lost = ask && !asks;
  useEffect(() => {
    if (lost) stepBack(who);
  }, [lost, who]);
  const label = startWords(seated.length, least);

  return (
    <>
      <LayerPanel
        label={PLAYERS_WORD.who}
        // Once Start is tapped there is a game on its way.
        onClose={() => !busy && close()}
        band={
          <StepHeader
            step={PLAYERS_WORD.who}
            crew={crew}
            sees
            art={sheet.art}
            onBack={busy ? undefined : () => stepBack(START)}
            name={<NameInPlace value={draft.title} fallback={sheet.name} label={START_WORD.gameName} look="type-step" onChange={(title) => change({ ...draft, title })} />}
            sub={!draft.title && START_WORD.tapToName}
          />
        }
        buttons={
          <>
            <Button kind="outline" size="full" className="flex-1" disabled={busy} onClick={() => cancelStart(me.id)}>{START_WORD.cancel}</Button>
            <Button
              size="full"
              className="flex-1 whitespace-nowrap"
              disabled={!ready || busy}
              onClick={() => (asks ? stepOverlay(whoStep(sheet.id, crew?.id ?? null, true)) : begin())}
            >
              {label}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <GamePicker
            crew={faces}
            names={names}
            picked={draft.picked}
            onToggle={(id) => (most !== null && seated.length >= most && !draft.picked.includes(id) ? undefined : change(togglePick(draft, id)))}
            onAddName={(name) => change(addName(draft, crypto.randomUUID(), name))}
          />
          {seated.length > 0 && <SheetPreview names={seated} onSwap={(a, b) => change(swapSeats(draft, a, b))} />}
        </div>
      </LayerPanel>
      {ask && asks && <StartCrew draft={draft} playing={!!crew && draft.picked.includes(crew.myPersonId)} start={label} busy={busy} onStart={begin} onClose={() => stepBack(who)} />}
    </>
  );
}
