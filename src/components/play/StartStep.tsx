"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/parts/Button";
import { ChoiceRow } from "@/components/parts/ChoiceRow";
import { CrewDot, CrewStrip, NoCrewDot } from "@/components/parts/CrewDot";
import { GameTile } from "@/components/parts/GameGlyph";
import { BottomSheet, LayerPanel } from "@/components/parts/Overlay";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { LogoBlank } from "@/components/parts/LogoBlank";
import { closeOverlay, stepBack, stepOverlay } from "@/hooks/useOverlay";
import { useAuthUser } from "@/lib/auth-context";
import { CATEGORY_ART } from "@/lib/gameArt";
import { SHEETS } from "@/lib/sheets/library";
import { trpc } from "@/lib/trpc-client";
import { GAME_CREW_WORD, GOLF_WORD, START_WORD } from "@/lib/vocabulary";
import { crewHere, lastCrew, leaveCrewHere, rememberCrew } from "./lastCrew";
import { golfStep, NO_CREW, START, START_CREW, whoStep } from "./paths";
import { cancelStart, dropDrafts } from "./startDrafts";

/** + Start's first step: which crew, and which game. */
export function StartStep({ crewsOpen }: { crewsOpen: boolean }) {
  const user = useAuthUser();
  const { data } = trpc.crews.mine.useQuery(undefined, { enabled: !!user });
  const [picked, setPicked] = useState<string | null>(null);
  const close = () => closeOverlay();
  const shutCrews = () => stepBack(START);

  const crews = data?.filter((c) => !c.archived_at && !c.deleted_at) ?? [];
  // On a crew's page it's that crew, and anywhere else the crew of the last game started here.
  // An archived crew starts nothing, so on its page it's the last one too.
  const here = crews.find((c) => c.id === crewHere())?.id;
  const wanted = picked ?? (user && data ? (here ?? lastCrew(user.id)) : null);
  const crew = wanted === NO_CREW ? undefined : (crews.find((c) => c.id === wanted) ?? crews[0]);
  const pick = (id: string) => {
    setPicked(id);
    leaveCrewHere();
    if (user) rememberCrew(user.id, id);
    shutCrews();
  };
  const crewId = crew?.id ?? null;
  const games = [{ id: "golf", name: GOLF_WORD.name, about: GOLF_WORD.about, art: CATEGORY_ART.golf, step: golfStep("how", crewId) }, ...SHEETS.map((s) => ({ ...s, step: whoStep(s.id, crewId) }))];
  const choose = (step: string) => {
    if (user) dropDrafts(user.id);
    stepOverlay(step);
  };

  return (
    <LayerPanel
      label={START_WORD.what}
      onClose={close}
      band={
        <>
          {crew && <CrewStrip color={crew.color} />}
          <div className="flex h-14 items-center px-4">
            {crews.length > 0 && (
              <button type="button" onClick={() => stepOverlay(START_CREW)} aria-haspopup="dialog" className="flex h-11 max-w-[250px] cursor-pointer items-center gap-2 rounded-full border-[1.5px] border-band-line pr-3 pl-[5px]">
                {crew ? <CrewDot color={crew.color} mark={crew.mark} /> : <NoCrewDot />}
                <span className="truncate type-chip">{crew?.name ?? START_WORD.noCrew}</span>
                <ChevronDown aria-hidden="true" size={14} strokeWidth={2.6} className="shrink-0 text-band-quiet" />
              </button>
            )}
          </div>
          <h1 className="flex flex-col px-4 pt-1 pb-4">
            <span className="type-display">{START_WORD.lead}</span>
            <LogoBlank words={START_WORD.answer} />
          </h1>
        </>
      }
      buttons={<Button kind="outline" size="full" className="flex-1" onClick={() => cancelStart(user?.id)}>{START_WORD.cancel}</Button>}
    >
      <div className="flex flex-col gap-2">
        <SectionLabel>{START_WORD.what}</SectionLabel>
        {data &&
          games.map((s) => (
            <button key={s.id} type="button" onClick={() => choose(s.step)} className="flex min-h-16 cursor-pointer items-center gap-3 rounded-[14px] border-[1.5px] border-line bg-card px-3.5 py-2 text-left">
              <GameTile art={s.art} size={40} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="type-row-title">{s.name}</span>
                <span className="type-sub text-quiet">{s.about}</span>
              </span>
              <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-quiet" />
            </button>
          ))}
      </div>
      {crewsOpen && crews.length > 0 && (
        <BottomSheet title={START_WORD.whichCrew} onClose={shutCrews} action={null}>
          <div role="radiogroup" aria-label={START_WORD.whichCrew} className="flex flex-col gap-1.5">
            <ChoiceRow title={GAME_CREW_WORD.none} sub={GAME_CREW_WORD.sees(null)} on={!crew} lead={<NoCrewDot plus />} onPick={() => pick(NO_CREW)} />
            <div className="pt-1.5"><SectionLabel>{GAME_CREW_WORD.yourCrews}</SectionLabel></div>
            {crews.map((c) => <ChoiceRow key={c.id} title={c.name} on={c.id === crew?.id} lead={<CrewDot color={c.color} mark={c.mark} />} onPick={() => pick(c.id)} />)}
          </div>
        </BottomSheet>
      )}
    </LayerPanel>
  );
}
