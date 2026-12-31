"use client";

import { Button } from "@/components/parts/Button";
import { GamePicker } from "@/components/parts/GamePicker";
import { BottomSheet } from "@/components/parts/Overlay";
import type { PickableFace } from "@/components/parts/PersonFace";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { StartsAtRows } from "@/components/parts/StartsAtRows";
import { useCrewFaces } from "@/hooks/useCrewFaces";
import { useKept } from "@/hooks/useKept";
import { isGolf, MOST_GOLFERS } from "@/lib/golf";
import { hasScores, seatsOf } from "@/lib/playSetup";
import { START_ROUND } from "@/lib/sheets/result";
import { addPlayerWords, GEAR_WORD } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";

/** + Add a player: as many as are picked, and the number each starts at once a score sheet has scores. */
export function AddPlayer({ onClose }: { onClose: () => void }) {
  const { game, saveSetup, enter } = useThisGame();
  const crew = useCrewFaces(game.crewId)?.filter((f) => !game.players.some((p) => p.personId === f.id));
  const [names, setNames] = useKept<PickableFace[]>("addNames", []);
  const [picked, pick] = useKept<string[]>("addPicked", []);
  const [starts, setStarts] = useKept<Record<string, string>>("addStarts", {});
  const golf = isGolf(game);
  const late = !golf && hasScores(game);
  const room = golf ? MOST_GOLFERS - game.players.length : Infinity;
  const all = [...(crew ?? []), ...names];
  // Someone else may have put one of them in, or filled a seat, since.
  const who = picked.flatMap((id) => all.find((f) => f.id === id) ?? []).slice(0, room);
  const startOf = (id: string) => starts[id] ?? "0";

  const add = () => {
    const joining = who.map((f, i) => ({
      from: f.id,
      player: {
        id: crypto.randomUUID(), name: f.name, personId: f.plain ? null : f.id, mark: f.mark ?? null, avatarUrl: f.photo ?? null, groupId: golf ? (game.players[0]?.groupId ?? null) : null,
        strokes: null, seat: game.players.length + i, joinedAt: new Date().toISOString(),
      },
    }));
    const players = [...game.players, ...joining.map((j) => j.player)];
    saveSetup({
      setup: { players: seatsOf(players) },
      shown: { players },
      kept: { addNames: names, addPicked: picked, addStarts: starts },
      then: () => {
        for (const { from, player } of late ? joining : []) {
          const start = Number(startOf(from)) || 0;
          if (start !== 0) enter({ unitId: player.id, round: START_ROUND }, start);
        }
      },
    });
    onClose();
  };

  return (
    <BottomSheet title={GEAR_WORD.addPlayer} onClose={onClose} action={<Button size="full" disabled={!who.length} onClick={add}>{addPlayerWords(who.map((f) => f.name))}</Button>}>
      <GamePicker
        crew={game.crewId ? (crew ?? []) : null}
        names={names}
        picked={who.map((f) => f.id)}
        full={who.length >= room}
        onToggle={(id) => (picked.includes(id) ? pick(picked.filter((p) => p !== id)) : who.length < room && pick([...picked, id]))}
        onAddName={(name) => {
          const id = crypto.randomUUID();
          setNames([...names, { id, name, plain: true }]);
          pick([...picked, id]);
        }}
      />
      {late && who.length > 0 && (
        <div className="flex flex-col gap-2 pt-2">
          <SectionLabel>{GEAR_WORD.startsAt}</SectionLabel>
          <StartsAtRows people={who} value={startOf} onChange={(id, typed) => setStarts({ ...starts, [id]: typed })} />
        </div>
      )}
    </BottomSheet>
  );
}
