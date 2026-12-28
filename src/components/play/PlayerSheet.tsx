"use client";

import { useState } from "react";
import { Button } from "@/components/parts/Button";
import { ConfirmCard } from "@/components/parts/ConfirmCard";
import { BottomSheet } from "@/components/parts/Overlay";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { TextField } from "@/components/parts/TextField";
import { golfSeats, isGolf } from "@/lib/golf";
import type { GamePlayer } from "@/lib/playedGame";
import { seatsOf } from "@/lib/playSetup";
import { rulesOf } from "@/lib/sheets/library";
import { GEAR_WORD, removeWords } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";

const LONGEST = 80;

/** One player, tapped behind the gear. A crew person's name, or an account's, is theirs to change, and not this game's. */
export function PlayerSheet({ player, onClose }: { player: GamePlayer; onClose: () => void }) {
  const { game, saveSetup, removePlayer, savingSetup } = useThisGame();
  const [name, setName] = useState(player.name);
  const [asking, ask] = useState(false);
  const words = removeWords(player.name);
  const rename = () => {
    const typed = name.trim();
    if (!typed) return setName(player.name);
    if (typed === player.name) return;
    const players = game.players.map((p) => (p.id === player.id ? { ...p, name: typed } : p));
    saveSetup({ setup: { players: seatsOf(players) }, shown: { players } });
  };
  return (
    <BottomSheet title={player.name} onClose={onClose}>
      {!player.personId && player.id !== game.meId && (
        <>
          <SectionLabel>{GEAR_WORD.name}</SectionLabel>
          <TextField aria-label={GEAR_WORD.name} maxLength={LONGEST} autoComplete="off" autoCapitalize="words" enterKeyHint="done" value={name} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        </>
      )}
      {(isGolf(game) ? golfSeats(game).remove : game.players.length > rulesOf(game.config).players.least) &&
        (asking ? (
          <ConfirmCard
            question={words.ask}
            line={game.scores.some((s) => s.unitId === player.id && s.value !== null) ? words.line : undefined}
            action={GEAR_WORD.remove}
            busy={savingSetup}
            onConfirm={() => removePlayer(player.id, { onSuccess: onClose })}
            onCancel={() => ask(false)}
          />
        ) : (
          <Button kind="danger" className="self-start" onClick={() => ask(true)}>{GEAR_WORD.removeFromGame}</Button>
        ))}
    </BottomSheet>
  );
}
