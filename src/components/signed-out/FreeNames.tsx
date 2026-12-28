"use client";

import { useState } from "react";
import { Button } from "@/components/parts/Button";
import { GamePicker } from "@/components/parts/GamePicker";
import { NameInPlace } from "@/components/parts/NameInPlace";
import { LayerPanel } from "@/components/parts/Overlay";
import { StepHeader } from "@/components/parts/StepHeader";
import { NO_CREW } from "@/components/play/paths";
import { cancelStart, draftKey, dropDraft, keepDraft, readDraft } from "@/components/play/startDrafts";
import { keepFreeSheet } from "@/hooks/useFreeSheet";
import { closeOverlay } from "@/hooks/useOverlay";
import { freeSheet, MOST_FREE } from "@/lib/freeSheet";
import { FREE_SHEET } from "@/lib/sheets/library";
import { addName, newDraft, togglePick, type StartDraft } from "@/lib/startDraft";
import { FREE_SHEET_WORD, PLAYERS_WORD, START_WORD } from "@/lib/vocabulary";

/** In place of an account's id. */
const NOBODY = "signed-out";
const KEY = draftKey(NOBODY, FREE_SHEET.id, NO_CREW);
const close = () => closeOverlay();

/** Who's playing, for someone signed out: names, and nobody is "me" yet. */
export function FreeNames({ onStarted }: { onStarted: () => void }) {
  const [draft, setDraft] = useState(() => readDraft(KEY) ?? newDraft(crypto.randomUUID(), null));
  const change = (next: StartDraft) => {
    setDraft(next);
    keepDraft(KEY, next);
  };
  const full = draft.picked.length >= MOST_FREE;
  const start = () => {
    keepFreeSheet(freeSheet(draft, () => crypto.randomUUID()));
    dropDraft(KEY);
    closeOverlay(onStarted);
  };
  return (
    <LayerPanel
      label={PLAYERS_WORD.who}
      onClose={close}
      band={
        <StepHeader
          step={PLAYERS_WORD.who}
          crew={null}
          art={FREE_SHEET.art}
          onBack={close}
          name={<NameInPlace value={draft.title} fallback={FREE_SHEET.name} label={START_WORD.gameName} look="type-step" onChange={(title) => change({ ...draft, title })} />}
          sub={!draft.title && START_WORD.tapToName}
        />
      }
      buttons={
        <>
          <Button kind="outline" size="full" className="flex-1" onClick={() => cancelStart(NOBODY)}>{START_WORD.cancel}</Button>
          <Button size="full" className="flex-1" disabled={!draft.picked.length} onClick={start}>{FREE_SHEET_WORD.start}</Button>
        </>
      }
    >
      <GamePicker
        crew={null}
        names={draft.names}
        picked={draft.picked}
        full={full}
        hints={{ ...PLAYERS_WORD, everyoneHint: FREE_SHEET_WORD.upTo }}
        onToggle={(id) => (full && !draft.picked.includes(id) ? undefined : change(togglePick(draft, id)))}
        onAddName={(name) => change(addName(draft, crypto.randomUUID(), name))}
      />
    </LayerPanel>
  );
}
