"use client";

import { useState } from "react";
import { Button } from "@/components/parts/Button";
import { GamePicker } from "@/components/parts/GamePicker";
import { BottomSheet } from "@/components/parts/Overlay";
import type { PickableFace } from "@/components/parts/PersonFace";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { TextField } from "@/components/parts/TextField";
import { useCrewFaces } from "@/hooks/useCrewFaces";
import { isGolf } from "@/lib/golf";
import { hasScores, seatsOf } from "@/lib/playSetup";
import { START_ROUND } from "@/lib/sheets/result";
import { GEAR_WORD, PLAYERS_WORD } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";

/** + Add a player: one more, and the number they start at once a score sheet has scores. */
export function AddPlayer({ onClose }: { onClose: () => void }) {
  const { game, saveSetup, enter } = useThisGame();
  const crew = useCrewFaces(game.crewId)?.filter((f) => !game.players.some((p) => p.personId === f.id));
  const [names, setNames] = useState<PickableFace[]>([]);
  const [picked, pick] = useState<string | null>(null);
  const [startsAt, setStartsAt] = useState("0");
  const golf = isGolf(game);
  const late = !golf && hasScores(game);
  const who = [...(crew ?? []), ...names].find((f) => f.id === picked);

  const add = () => {
    if (!who) return;
    const id = crypto.randomUUID();
    const seat = game.players.length;
    const players = [...game.players, { id, name: who.name, personId: who.plain ? null : who.id, mark: who.mark ?? null, avatarUrl: who.photo ?? null, groupId: golf ? (game.players[0]?.groupId ?? null) : null, strokes: null, seat, joinedAt: new Date().toISOString() }];
    const start = Number(startsAt) || 0;
    saveSetup({ setup: { players: seatsOf(players) }, shown: { players }, then: () => late && start !== 0 && enter({ unitId: id, round: START_ROUND }, start) });
    onClose();
  };

  return (
    <BottomSheet title={GEAR_WORD.addPlayer} onClose={onClose} action={<Button size="full" disabled={!who} onClick={add}>{PLAYERS_WORD.add}{who && ` ${who.name}`}</Button>}>
      <GamePicker
        crew={game.crewId ? (crew ?? []) : null}
        names={names}
        picked={picked ? [picked] : []}
        onToggle={(id) => pick(id === picked ? null : id)}
        onAddName={(name) => {
          const id = crypto.randomUUID();
          setNames([...names, { id, name, plain: true }]);
          pick(id);
        }}
      />
      {late && (
        <div className="flex flex-col gap-2 pt-2">
          <SectionLabel>{GEAR_WORD.startsAt}</SectionLabel>
          <TextField aria-label={GEAR_WORD.startsAt} inputMode="numeric" maxLength={6} autoComplete="off" value={startsAt} onFocus={(e) => e.currentTarget.select()} onChange={(e) => /^-?\d*$/.test(e.target.value) && setStartsAt(e.target.value)} />
        </div>
      )}
    </BottomSheet>
  );
}
