"use client";

import { Button } from "@/components/parts/Button";
import { ChoiceRow } from "@/components/parts/ChoiceRow";
import { CrewDot, NoCrewDot } from "@/components/parts/CrewDot";
import { BottomSheet } from "@/components/parts/Overlay";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { useKept } from "@/hooks/useKept";
import { anyIn, type CrewFit } from "@/lib/gameCrew";
import type { StartDraft } from "@/lib/startDraft";
import { trpc } from "@/lib/trpc-client";
import { GAME_CREW_WORD } from "@/lib/vocabulary";
import { crewLine } from "./GameCrew";
import type { Table } from "./useTable";

/** Everyone typed who is playing. */
const typedIn = (draft: StartDraft) => draft.names.filter((n) => draft.picked.includes(n.id));

/**
 * Whether Start asks which crew: one is picked, others are playing, and none of them is in it. A name typed as someone in
 * the crew has it counts as them.
 */
export function asksCrew(draft: StartDraft, { crew, faces }: Pick<Table, "crew" | "faces">): boolean {
  const others = (faces ?? []).filter((f) => f.id !== crew?.myPersonId);
  const names = typedIn(draft);
  return !!crew && names.length > 0 && !others.some((f) => draft.picked.includes(f.id)) && !anyIn(names, others);
}

/**
 * Which crew?, on the way from Start to the game (Zach, 29 Dec). No crew to begin with: a game can't leave its crew, so
 * a round with friends isn't put in the family's by accident.
 */
export function StartCrew({ draft, playing, start, busy, onStart, onClose }: {
  draft: StartDraft;
  /** Whether I am. */
  playing: boolean;
  /** What the button says. */
  start: string;
  busy: boolean;
  /** Null: in no crew. `newCrew`: and then make one from it. */
  onStart: (crew: CrewFit | null, newCrew?: boolean) => void;
  onClose: () => void;
}) {
  const names = typedIn(draft).map(({ id, name }) => ({ id, name }));
  const { data: crews, isError } = trpc.gameCrew.crewsWith.useQuery({ names, playing }, { staleTime: 0 });
  const [picked, pick] = useKept<string | null>("startCrew", null);
  const crew = crews?.find((c) => c.id === picked) ?? null;
  return (
    <BottomSheet
      title={GAME_CREW_WORD.which}
      onClose={() => !busy && onClose()}
      action={<Button size="full" disabled={busy} onClick={() => onStart(crew)}>{start}</Button>}
    >
      <div role="radiogroup" aria-label={GAME_CREW_WORD.which} className="flex flex-col gap-1.5">
        <ChoiceRow title={GAME_CREW_WORD.none} sub={GAME_CREW_WORD.sees(null)} on={!crew} lead={<NoCrewDot plus />} onPick={() => pick(null)} />
        {!!crews?.length && <div className="pt-1.5"><SectionLabel>{GAME_CREW_WORD.yourCrews}</SectionLabel></div>}
        {crews?.map((c) => <ChoiceRow key={c.id} title={c.name} sub={crewLine(c, names)} on={c === crew} lead={<CrewDot color={c.color} mark={c.mark} />} onPick={() => pick(c.id)} />)}
      </div>
      {(crews || isError) && <Button kind="add" size="full" disabled={busy} onClick={() => onStart(null, true)}>+ {GAME_CREW_WORD.newCrew}</Button>}
    </BottomSheet>
  );
}
