"use client";

import type { inferRouterOutputs } from "@trpc/server";
import { ChevronLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/parts/Button";
import { CrewDot, CrewStrip } from "@/components/parts/CrewDot";
import { GameTile } from "@/components/parts/GameGlyph";
import { GamePicker } from "@/components/parts/GamePicker";
import { NameInPlace } from "@/components/parts/NameInPlace";
import { LayerPanel } from "@/components/parts/Overlay";
import type { PickableFace } from "@/components/parts/PersonFace";
import { SheetPreview } from "@/components/parts/SheetPreview";
import { useCrewFaces } from "@/hooks/useCrewFaces";
import { closeOverlay, showOverlay, stepBack } from "@/hooks/useOverlay";
import { useAuthUser } from "@/lib/auth-context";
import { rulesFor, SHEET_GAME_TYPE, sheetById, type SheetDefinition } from "@/lib/sheets/library";
import { addName, newDraft, playersOf, swapSeats, togglePick, type StartDraft } from "@/lib/startDraft";
import { trpc } from "@/lib/trpc-client";
import type { AppRouter } from "@/server/router";
import { PLAYERS_WORD, START_WORD, startWords } from "@/lib/vocabulary";
import { NO_CREW, START } from "./paths";

type Crew = inferRouterOutputs<AppRouter>["crews"]["mine"][number];
type Me = { id: string; name: string };

/** + Start's second step: who's playing. `crewId` is `NO_CREW` for none. */
export function WhoStep({ sheetId, crewId, onStarted }: { sheetId: string; crewId: string; onStarted: (gameId: string) => void }) {
  const user = useAuthUser();
  const sheet = sheetById(sheetId);
  const crews = trpc.crews.mine.useQuery(undefined, { enabled: !!user });
  const me = trpc.users.getMe.useQuery(undefined, { enabled: !!user });
  const crew = crews.data?.find((c) => c.id === crewId && !c.archived_at && !c.deleted_at) ?? null;
  // A link to a sheet or a crew that isn't there starts over.
  const lost = !sheet || (!!crews.data && !crew && crewId !== NO_CREW);
  useEffect(() => {
    if (lost) showOverlay(START);
  }, [lost]);
  const faces = useCrewFaces(crew?.id ?? null, crew?.myPersonId);
  if (!user || !sheet || !crews.data || !me.data || lost || (crew && !faces)) {
    return <LayerPanel label={PLAYERS_WORD.who} onClose={close} band={<div className="h-[134px]" />} buttons={<Button kind="outline" size="full" className="flex-1" onClick={close}>{START_WORD.cancel}</Button>} />;
  }
  return <Who key={crew?.id ?? NO_CREW} sheet={sheet} crew={crew} faces={faces ?? null} me={{ id: user.id, name: me.data.name }} onStarted={onStarted} />;
}

const close = () => closeOverlay();

const read = (key: string): StartDraft | null => {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null") as StartDraft | null;
  } catch {
    return null;
  }
};

function Who({ sheet, crew, faces, me, onStarted }: { sheet: SheetDefinition; crew: Crew | null; faces: PickableFace[] | null; me: Me; onStarted: (gameId: string) => void }) {
  const key = `pmdf.start.v1:${me.id}:${sheet.id}:${crew?.id ?? NO_CREW}`;
  const [draft, setDraft] = useState(() => read(key) ?? newDraft(crypto.randomUUID(), crew ? { personId: crew.myPersonId } : me));
  const change = (next: StartDraft) => {
    setDraft(next);
    sessionStorage.setItem(key, JSON.stringify(next));
  };
  const start = trpc.play.start.useMutation({
    onSuccess: ({ id }) => {
      sessionStorage.removeItem(key);
      onStarted(id);
    },
  });

  const names: PickableFace[] = draft.names.map((n) => ({ ...n, plain: !n.isMe }));
  const all = [...(faces ?? []), ...names];
  const seated = draft.picked.flatMap((id) => all.find((f) => f.id === id) ?? []);
  const { least, most } = rulesFor(sheet).players;
  const ready = seated.length >= least;
  const busy = start.isPending || start.isSuccess;

  return (
    <LayerPanel
      label={PLAYERS_WORD.who}
      // Once Start is tapped there is a game on its way.
      onClose={() => !busy && close()}
      band={
        <>
          {crew && <CrewStrip color={crew.color} />}
          <div className="flex flex-col gap-2.5 px-2 pt-1.5 pb-[18px]">
            <div className="flex h-11 items-center gap-1.5">
              <button type="button" onClick={() => stepBack(START)} disabled={busy} aria-label="Back" className="flex h-11 w-10 cursor-pointer items-center justify-center">
                <ChevronLeft aria-hidden="true" size={22} strokeWidth={2.4} />
              </button>
              <h1 className="flex-1 type-row-title text-band-quiet">{PLAYERS_WORD.who}</h1>
              {crew && <span role="img" aria-label={crew.name} className="flex pr-2"><CrewDot color={crew.color} mark={crew.mark} /></span>}
            </div>
            <div className="flex items-center gap-3 px-2">
              <GameTile art={sheet.art} size={56} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <NameInPlace value={draft.title} fallback={sheet.name} label={START_WORD.gameName} look="type-step" onChange={(title) => change({ ...draft, title })} />
                {!draft.title && <span className="type-sub text-band-quiet">{START_WORD.tapToName}</span>}
              </div>
            </div>
          </div>
        </>
      }
      buttons={
        <>
          <Button kind="outline" size="full" className="flex-1" disabled={busy} onClick={close}>{START_WORD.cancel}</Button>
          <Button
            size="full"
            className="flex-1 whitespace-nowrap"
            disabled={!ready || busy}
            onClick={() =>
              start.mutate({
                gameId: draft.gameId, crewId: crew?.id ?? null, gameTypeId: SHEET_GAME_TYPE, sheet: sheet.id,
                setup: { name: draft.title.trim() || null, players: playersOf(draft, (faces ?? []).map((f) => f.id), () => crypto.randomUUID()) },
              })
            }
          >
            {startWords(seated.length, least)}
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
  );
}
