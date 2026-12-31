"use client";

import { useKept } from "@/hooks/useKept";
import { PLAYERS_WORD } from "@/lib/vocabulary";
import { NameDialog } from "./NameDialog";
import { AddTile, PersonFace, type PickableFace } from "./PersonFace";
import { SectionLabel } from "./SectionLabel";

/**
 * `ds.game_picker`: who's playing, at game time. The crew's people, then names for this game only, ending in the +.
 * With no crew it's names alone.
 */
export function GamePicker({ crew, names, picked, onToggle, onAddName, hints = PLAYERS_WORD, full = false }: {
  /** Null: no crew. */
  crew: PickableFace[] | null;
  names: PickableFace[];
  picked: readonly string[];
  onToggle: (id: string) => void;
  onAddName: (name: string) => void;
  /** The line under each heading, where a game has its own. */
  hints?: { crewHint: string; namesHint: string; everyoneHint: string };
  /** Nobody else fits, so there is no +. */
  full?: boolean;
}) {
  const [adding, setAdding] = useKept("naming", false);
  const faces = (list: PickableFace[]) => list.map((f) => <PersonFace key={f.id} face={f} on={picked.includes(f.id)} onToggle={() => onToggle(f.id)} />);
  return (
    <div className="flex flex-col gap-4">
      {/* With the whole crew already in, there's nobody to pick, so no heading. */}
      {!!crew?.length && (
        <section className="flex flex-col gap-2.5">
          <SectionLabel hint={hints.crewHint}>{PLAYERS_WORD.crewMembers}</SectionLabel>
          <div className="grid grid-cols-4 gap-x-1 gap-y-[18px] pt-1.5">{faces(crew)}</div>
        </section>
      )}
      <section className="flex flex-col gap-2.5">
        <SectionLabel hint={crew ? hints.namesHint : hints.everyoneHint}>{PLAYERS_WORD.addNames}</SectionLabel>
        <div className="grid grid-cols-4 gap-x-1 gap-y-[18px] pt-1.5">
          {faces(names)}
          {!full && <AddTile label={PLAYERS_WORD.add} onClick={() => setAdding(true)} />}
        </div>
      </section>
      {adding && (
        <NameDialog
          onClose={() => setAdding(false)}
          onAdd={(name) => {
            onAddName(name);
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}
