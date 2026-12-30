"use client";

import { MatchCard } from "@/components/parts/MatchCard";
import { PlacesList } from "@/components/parts/PlacesList";
import { ResultCard } from "@/components/parts/ResultCard";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { deadPot, golfPlaces, golfWinner, matchWords, sidesOf } from "@/lib/golf";
import { roundEntry } from "@/lib/golfEntry";
import { matchStates } from "@/lib/playedGame";
import { golfResultLine, GOLF_WORD, skinsWords } from "@/lib/vocabulary";
import { AfterButtons, AfterFinish } from "./Finished";
import { useThisGame } from "./GameProvider";
import { faceOf } from "./GolfRound";
import { GolfScorecard } from "./GolfScorecard";
import { NotInResult } from "./NotInResult";

const COLUMN = "mx-auto flex w-full flex-1 flex-col gap-3 px-3 pt-3.5 pb-[max(12px,env(safe-area-inset-bottom))] lg:max-w-[650px] lg:pt-6";

/** A finished round of golf: who won, everyone's place or the match, and the same again. */
export function GolfFinished({ card }: { card: { open: boolean; onOpen: () => void; onClose: () => void } }) {
  const { game } = useThisGame();
  const { title, what } = golfWinner(game);
  const match = game.gameTypeId === "gtt_match_play" ? game.matches[0] : undefined;
  const sides = match && sidesOf(game, match);
  const dead = game.gameTypeId === "gtt_skins" ? deadPot(game) : null;
  const entry = roundEntry(game);
  return (
    <div className={COLUMN}>
      <ResultCard title={title} sub={golfResultLine({ what, course: game.courseName, finishedAt: game.finishedAt })} />
      <NotInResult />
      <section className="flex flex-col gap-2 pt-1">
        <div className="px-1"><SectionLabel>{GOLF_WORD.final}</SectionLabel></div>
        {sides ? (
          <MatchCard a={{ names: sides[0].players.map((p) => p.name) }} b={{ names: sides[1].players.map((p) => p.name) }} {...matchWords(matchStates(game).get(match.id), true)} />
        ) : (
          <PlacesList rows={golfPlaces(game).map(({ id, ...row }) => ({ ...row, face: faceOf(game.players.find((p) => p.id === id)!) }))} />
        )}
        {dead && <p className="px-1 type-sub text-quiet">{skinsWords.dead(dead.hole, dead.pot)}</p>}
      </section>
      <AfterFinish onCard={card.onOpen} />
      {card.open && <GolfScorecard game={game} courseName={game.courseName} entry={entry} at={entry.card.units[0].label} unsaved={() => false} onClose={card.onClose} />}
    </div>
  );
}

/** The same before the round has been read: only what is always there. */
export const GolfFinishedFrame = ({ correct, says }: { correct: boolean; says: string | null }) => (
  <div className={COLUMN}>
    {says && <p role="status" className="px-1 type-sub text-quiet">{says}</p>}
    <AfterButtons card correct={correct} />
  </div>
);
