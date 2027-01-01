"use client";

import { useEffect, useRef } from "react";
import { BottomSheet } from "@/components/parts/Overlay";
import { useKept } from "@/hooks/useKept";
import { gameLockState } from "@/lib/gameLifecycle";
import { isSignedOut } from "@/lib/signedOut";
import { GEAR_WORD } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";

/** What `play.saveSetup` takes. */
const LONGEST = 2000;

/** Special rules: whoever runs the game writes them, and everyone reads them. */
export function SpecialRules({ onClose }: { onClose: () => void }) {
  const { game, manage, saveSetup } = useThisGame();
  const [typed, setTyped, brought] = useKept("specialRules", game.specialRules ?? "");
  /** As last sent. What is brought back after signing in again wasn't, and nobody leaves it, so closing sends it too. */
  const sent = useRef<string | null | undefined>(game.specialRules);
  useEffect(() => {
    if (brought) sent.current = undefined;
  }, [brought]);
  const mayWrite = manage && !gameLockState(game).isLocked;
  const save = () => {
    const text = typed.trim() || null;
    if (!mayWrite || isSignedOut() || text === sent.current) return;
    sent.current = text;
    saveSetup({ setup: { rulesForToday: text }, shown: { specialRules: text }, kept: { specialRules: typed } });
  };
  const close = () => {
    save();
    onClose();
  };
  return (
    <BottomSheet title={GEAR_WORD.rules} onClose={close}>
      {mayWrite ? (
        <textarea
          aria-label={GEAR_WORD.rules}
          placeholder={GEAR_WORD.rulesHint}
          rows={6}
          maxLength={LONGEST}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={save}
          className="w-full shrink-0 resize-none rounded-xl border-[1.5px] border-line bg-card px-3.5 py-3 type-input outline-none placeholder:text-faint focus:border-pen-text"
        />
      ) : (
        <p className="type-body break-words whitespace-pre-wrap">{game.specialRules}</p>
      )}
    </BottomSheet>
  );
}
