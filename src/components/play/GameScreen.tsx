"use client";

import { ScrollText, Settings } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { CrewDot } from "@/components/parts/CrewDot";
import { useOverlay } from "@/hooks/useOverlay";
import { isStrokePlay } from "@/lib/golf";
import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { GEAR_WORD } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";
import { AfterFinish, Correcting, Result, SaveChanges } from "./Finished";
import { AskToFinish } from "./AskToFinish";
import { GolfRound } from "./GolfRound";
import { rememberGolf } from "./golfSeen";
import { settingsPath } from "./paths";
import { Screen } from "./Screen";
import { ScoreSheet } from "./ScoreSheet";
import { SpecialRules } from "./SpecialRules";

const RULES = "rules";
const CARD = "card";
const ICON = "flex h-11 w-9 cursor-pointer items-center justify-center";

/** The top right of a sheet: its rules, its settings, and its crew. */
export function SheetIcons({ gameId, manage, rules, onRules, crew }: { gameId: string; manage: boolean; rules: boolean; onRules?: () => void; crew: { name: string; color: CrewColor; mark: CrewMark } | null }) {
  return (
    <div className="flex items-center">
      {(manage || rules) && (
        <button type="button" aria-label={GEAR_WORD.rules} onClick={onRules} className={ICON}><ScrollText aria-hidden="true" size={20} /></button>
      )}
      {manage && <Link href={settingsPath(gameId)} aria-label={GEAR_WORD.settings} className={ICON}><Settings aria-hidden="true" size={20} /></Link>}
      {crew && <span role="img" aria-label={crew.name} className="inline-flex pr-1 pl-1.5"><CrewDot color={crew.color} mark={crew.mark} /></span>}
    </div>
  );
}

/** One game, at /game/[gameId]. */
export function GameScreen() {
  const { game, title, manage, mayScore, enter, enterScore, unsaved, retryAll, locked, correcting, newer, leaveSheet } = useThisGame();
  const { open, show, close } = useOverlay();
  useEffect(() => leaveSheet, [leaveSheet]);
  const golf = isStrokePlay(game);
  useEffect(() => {
    if (golf) rememberGolf(game.id);
  }, [golf, game.id]);
  return (
    <Screen
      title={title}
      crew={game.crew?.color}
      right={<SheetIcons gameId={game.id} manage={manage} rules={!!game.specialRules} onRules={() => show(RULES)} crew={game.crew} />}
    >
      {golf ? (
        <GolfRound
          game={game} courseName={game.courseName} mayScore={mayScore} onEnter={enterScore} covered={!!open} unsaved={unsaved} onRetry={retryAll} newer={newer}
          card={{ open: open === CARD, onOpen: () => show(CARD), onClose: close }}
        />
      ) : <ScoreSheet
        key={locked ? "finished" : correcting ? "correcting" : "live"}
        top={locked ? <Result game={game} /> : correcting ? <Correcting /> : <AskToFinish />}
        foot={locked ? <AfterFinish /> : correcting && manage && <SaveChanges />}
        game={game} mayScore={mayScore} onEnter={enter} covered={!!open} unsaved={unsaved} onRetry={retryAll} newer={newer}
      />}
      {open === RULES && <SpecialRules onClose={close} />}
    </Screen>
  );
}
