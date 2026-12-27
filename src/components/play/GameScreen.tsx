"use client";

import { ScrollText, Settings } from "lucide-react";
import Link from "next/link";
import { CrewDot } from "@/components/parts/CrewDot";
import { useOverlay } from "@/hooks/useOverlay";
import { GEAR_WORD } from "@/lib/vocabulary";
import { Screen, useThisGame } from "./GameProvider";
import { AfterFinish, Correcting, Result, SaveChanges } from "./Finished";
import { settingsPath } from "./paths";
import { ScoreSheet } from "./ScoreSheet";
import { SpecialRules } from "./SpecialRules";

const RULES = "rules";
const ICON = "flex h-11 w-9 cursor-pointer items-center justify-center";

/** One game's sheet, at /game/[gameId]. */
export function GameScreen() {
  const { game, title, manage, mayScore, enter, unsaved, retryAll, locked, correcting } = useThisGame();
  const { open, show, close } = useOverlay();
  const { crew } = game;
  return (
    <Screen
      title={title}
      crew={crew?.color}
      right={
        <div className="flex items-center">
          {(manage || game.specialRules) && (
            <button type="button" aria-label={GEAR_WORD.rules} onClick={() => show(RULES)} className={ICON}><ScrollText aria-hidden="true" size={20} /></button>
          )}
          {manage && <Link href={settingsPath(game.id)} aria-label={GEAR_WORD.settings} className={ICON}><Settings aria-hidden="true" size={20} /></Link>}
          {crew && <span role="img" aria-label={crew.name} className="inline-flex pr-1 pl-1.5"><CrewDot color={crew.color} mark={crew.mark} /></span>}
        </div>
      }
    >
      <ScoreSheet
        key={locked ? "finished" : correcting ? "correcting" : "live"}
        top={locked ? <Result /> : correcting && <Correcting />}
        foot={locked ? <AfterFinish /> : correcting && manage && <SaveChanges />}
        game={game} mayScore={mayScore} onEnter={enter} covered={!!open} unsaved={unsaved} onRetry={retryAll}
      />
      {open === RULES && <SpecialRules onClose={close} />}
    </Screen>
  );
}
