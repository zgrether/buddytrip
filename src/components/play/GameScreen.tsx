"use client";

import { ScrollText, Settings } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CrewDot, NoCrewDot } from "@/components/parts/CrewDot";
import { useOverlay } from "@/hooks/useOverlay";
import { isGolf, type GolfFormat } from "@/lib/golf";
import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { GAME_CREW_WORD, GEAR_WORD, SHEET_WORD } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";
import { AfterFinish, Correcting, Result, SaveChanges } from "./Finished";
import { AskToFinish } from "./AskToFinish";
import { FinishAsk } from "./FinishAsk";
import { GameCrew } from "./GameCrew";
import { GolfFinished } from "./GolfFinished";
import { GolfRound, type GolfRoundProps } from "./GolfRound";
import { rememberGolf } from "./golfSeen";
import { NotInResult } from "./NotInResult";
import { useWayBack } from "./openedFrom";
import { FINISH, GAME_CREW, settingsPath } from "./paths";
import { Screen } from "./Screen";
import { ScoreSheet } from "./ScoreSheet";
import { SpecialRules } from "./SpecialRules";
import { useCancel } from "./useCancel";

const RULES = "rules";
const CARD = "card";
const ICON = "flex h-11 w-9 cursor-pointer items-center justify-center";

/** The top right of a sheet: its rules once it has some, its settings, and its crew. */
export function SheetIcons({ gameId, manage, rules, onRules, crew, mine = false, onCrew }: { gameId: string; manage: boolean; rules: boolean; onRules?: () => void; crew: { name: string; color: CrewColor; mark: CrewMark } | null; /** Theirs, and in no crew yet. */ mine?: boolean; onCrew?: () => void }) {
  return (
    <div className="flex items-center">
      {rules && (
        <button type="button" aria-label={GEAR_WORD.rules} onClick={onRules} className={ICON}><ScrollText aria-hidden="true" size={20} /></button>
      )}
      {manage && <Link href={settingsPath(gameId)} aria-label={GEAR_WORD.settings} className={ICON}><Settings aria-hidden="true" size={20} /></Link>}
      {crew && <button type="button" aria-label={crew.name} aria-haspopup="dialog" disabled={!onCrew} onClick={onCrew} className="flex size-11 cursor-pointer items-center justify-center"><CrewDot color={crew.color} mark={crew.mark} /></button>}
      {!crew && mine && <button type="button" aria-label={GAME_CREW_WORD.dot} aria-haspopup="dialog" onClick={onCrew} className="flex size-11 cursor-pointer items-center justify-center"><NoCrewDot plus /></button>}
    </div>
  );
}

/** How long a finish is on its way before it says so. */
const SAY_AFTER_MS = 1000;
/** While the game is closing the sheet is covered, so it enters what's typed, and it takes nothing more (P3-19). */
function useClosing() {
  const { closing } = useThisGame();
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => setLate(true), SAY_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [closing]);
  return closing ? { says: late ? SHEET_WORD.saving : null } : undefined;
}

/** A round that takes scores: a live one, or a finished one being put right. */
function LiveGolf({ covered, card }: Pick<GolfRoundProps, "covered" | "card">) {
  const { game, manage, mayScore, enterCell, unsaved, retryAll, newer, correcting, finish } = useThisGame();
  const { cancel, covered: asked } = useCancel();
  const closing = useClosing();
  return (
    <GolfRound
      game={game} courseName={game.courseName} mayScore={mayScore} onEnter={enterCell} covered={covered || asked || !!closing} waiting={closing} cancel={cancel} unsaved={unsaved} onRetry={retryAll} newer={newer} card={card}
      top={correcting ? undefined : <AskToFinish />}
      onFinish={manage ? finish : undefined}
    />
  );
}

/** A score sheet: live, finished, or being put right. */
function Sheet({ covered, onFinish }: { covered: boolean; onFinish: () => void }) {
  const { game, manage, mayScore, enter, unsaved, retryAll, newer, locked, correcting } = useThisGame();
  const { cancel, covered: asked } = useCancel();
  const closing = useClosing();
  return (
    <ScoreSheet
      top={locked ? <Result game={game} /> : correcting ? <Correcting /> : <AskToFinish />}
      under={locked && <NotInResult />}
      foot={locked ? <AfterFinish /> : correcting && manage && <SaveChanges cancel={cancel} />}
      asking={cancel?.asking}
      game={game} mayScore={mayScore} onEnter={enter} onFinish={manage && !correcting ? onFinish : undefined} covered={covered || asked || !!closing} waiting={closing} unsaved={unsaved} onRetry={retryAll} newer={newer}
    />
  );
}

/** One game, at /game/[gameId]. */
export function GameScreen() {
  const { game, title, manage, locked, correcting, leaveSheet } = useThisGame();
  const { open, show, close } = useOverlay();
  useEffect(() => leaveSheet, [leaveSheet]);
  const back = useWayBack(game.id);
  const golf = isGolf(game);
  const card = { open: open === CARD, onOpen: () => show(CARD), onClose: close };
  useEffect(() => {
    if (golf) rememberGolf({ gameId: game.id, format: game.gameTypeId as GolfFormat, finished: locked });
  }, [golf, game.id, game.gameTypeId, locked]);
  return (
    <Screen
      title={title}
      back={back}
      crew={game.crew?.color}
      right={<SheetIcons gameId={game.id} manage={manage} rules={!!game.specialRules} onRules={() => show(RULES)} crew={game.crew} mine={game.mine} onCrew={() => show(GAME_CREW)} />}
    >
      {golf && locked ? <GolfFinished card={card} />
      : golf ? <LiveGolf key={correcting ? "correcting" : "live"} covered={!!open} card={card} />
      : <Sheet key={locked ? "finished" : correcting ? "correcting" : "live"} covered={!!open} onFinish={() => show(FINISH)} />}
      {open === RULES && <SpecialRules onClose={close} />}
      {open === FINISH && <FinishAsk />}
      <GameCrew open={open} />
    </Screen>
  );
}
