"use client";

import { ChevronDown, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ChoiceRow } from "@/components/parts/ChoiceRow";
import { CrewDot, CrewStrip, NoCrewDot } from "@/components/parts/CrewDot";
import { GameTile } from "@/components/parts/GameGlyph";
import { BottomSheet } from "@/components/parts/Overlay";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { WrittenAnswer } from "@/components/parts/WrittenAnswer";
import { useOverlay } from "@/hooks/useOverlay";
import { useAuthUser } from "@/lib/auth-context";
import { SHEETS } from "@/lib/sheets/library";
import { trpc } from "@/lib/trpc-client";
import { START_WORD } from "@/lib/vocabulary";
import { HOME, NO_CREW, whoPath } from "./paths";

const CREWS = "crew";
const lastCrewKey = (accountId: string) => `pmdf.startCrew.v1:${accountId}`;

/** + Start, at /start: which crew, and which game. */
export function StartScreen() {
  const user = useAuthUser();
  const { data } = trpc.crews.mine.useQuery(undefined, { enabled: !!user });
  const [picked, setPicked] = useState<string | null>(null);
  const { open, show, close } = useOverlay();

  const crews = data?.filter((c) => !c.archived_at && !c.deleted_at) ?? [];
  // The crew of the last game started here, to begin with.
  const wanted = picked ?? (user && data ? localStorage.getItem(lastCrewKey(user.id)) : null);
  const crew = wanted === NO_CREW ? undefined : (crews.find((c) => c.id === wanted) ?? crews[0]);
  const pick = (id: string) => {
    setPicked(id);
    if (user) localStorage.setItem(lastCrewKey(user.id), id);
    close();
  };

  return (
    <div className="flex h-dvh flex-col bg-page text-ink">
      <header className="shrink-0 bg-band pt-[env(safe-area-inset-top)] pb-4 text-band-text">
        {crew && <CrewStrip color={crew.color} />}
        <div className="flex h-14 items-center justify-between gap-2 px-4">
          <Link replace href={HOME} aria-label={START_WORD.close} className="-ml-3.5 flex size-11 items-center justify-center">
            <X aria-hidden="true" size={20} strokeWidth={2.4} />
          </Link>
          {crews.length > 0 && (
            <button type="button" onClick={() => show(CREWS)} aria-haspopup="dialog" className="flex h-11 max-w-[250px] cursor-pointer items-center gap-2 rounded-full border-[1.5px] border-band-line pr-3 pl-[5px]">
              {crew ? <CrewDot color={crew.color} mark={crew.mark} /> : <NoCrewDot />}
              <span className="truncate type-chip">{crew?.name ?? START_WORD.noCrew}</span>
              <ChevronDown aria-hidden="true" size={14} strokeWidth={2.6} className="shrink-0 text-band-quiet" />
            </button>
          )}
        </div>
        <h1 className="flex flex-col px-4 pt-1">
          <span className="type-display">{START_WORD.lead}</span>
          <WrittenAnswer>{START_WORD.answer}</WrittenAnswer>
        </h1>
      </header>
      <main className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 pt-[18px] pb-4">
        <SectionLabel>{START_WORD.what}</SectionLabel>
        {data &&
          SHEETS.map((s) => (
            <Link key={s.id} href={whoPath(s.id, crew?.id ?? null)} className="flex min-h-16 items-center gap-3 rounded-[14px] border-[1.5px] border-line bg-card px-3.5 py-2">
              <GameTile art={s.art} size={40} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="type-row-title">{s.name}</span>
                <span className="type-sub text-quiet">{s.about}</span>
              </span>
              <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-quiet" />
            </Link>
          ))}
      </main>
      {open === CREWS && crews.length > 0 && (
        <BottomSheet title={START_WORD.whichCrew} onClose={close} action={null}>
          <div role="radiogroup" aria-label={START_WORD.whichCrew} className="flex flex-col gap-1.5">
            {crews.map((c) => <ChoiceRow key={c.id} title={c.name} on={c.id === crew?.id} lead={<CrewDot color={c.color} mark={c.mark} />} onPick={() => pick(c.id)} />)}
            <ChoiceRow title={START_WORD.names} sub={START_WORD.namesHint} on={!crew} lead={<NoCrewDot />} onPick={() => pick(NO_CREW)} />
          </div>
        </BottomSheet>
      )}
    </div>
  );
}
