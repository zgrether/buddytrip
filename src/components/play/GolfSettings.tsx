"use client";

import { Flag, ListChecks, Scale } from "lucide-react";
import { BottomSheet } from "@/components/parts/Overlay";
import { SettingsRow } from "@/components/parts/SettingsRow";
import { useOverlay } from "@/hooks/useOverlay";
import { GOLF_FORMATS, type GolfFormat } from "@/lib/golf";
import { courseAbout, courseOf, draftOf, golfChange, golfersFit, leadOf, strokesChange, type GolfDraft } from "@/lib/golfDraft";
import { hasScores, seatsOf } from "@/lib/playSetup";
import { COURSE_WORD, GEAR_WORD, GOLF_WORD } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";
import { Handicaps, MatchHandicap, Options, Ways } from "./GolfOptions";
import { faceOf } from "./GolfRound";
import { PickCourse } from "./PickCourse";

const COURSE = "course";
const FORMAT = "format";

/** The round, as the draft it is changed through. */
function useDraft() {
  const { game, saveSetup } = useThisGame();
  const draft = draftOf(game, courseOf(game));
  return {
    game, draft,
    golfers: game.players.map(faceOf),
    lead: leadOf(game, game.meId),
    /** How it's scored, and where. Not once there are scores. */
    change: (next: GolfDraft) => {
      const { setup, shown } = golfChange(game, next, leadOf(game, game.meId), () => crypto.randomUUID());
      saveSetup({ setup: { ...setup, players: seatsOf(shown.players) }, shown });
    },
    /** At any time. */
    giveStrokes: (next: GolfDraft) => {
      const { players, groups } = strokesChange(game, next);
      saveSetup({ setup: { players: seatsOf(players), ...(groups.length && { groups }) }, shown: { players, groups } });
    },
  };
}

/** The course and the format: rows to change them by, and plain once a score is in. */
export function CourseAndFormat() {
  const { game, draft, golfers, lead, change } = useDraft();
  const { open, show, close } = useOverlay();
  const set = hasScores(game);
  const { course, format } = draft;
  const how = [GOLF_FORMATS[format].name, draft.stableford && GOLF_WORD.stableford, draft.byScore && GOLF_WORD.byScore, draft.double > 0 && GOLF_WORD.double].filter(Boolean).join(" \u00b7 ");
  return (
    <>
      <SettingsRow icon={Flag} title={course ? course.name || GEAR_WORD.course : GEAR_WORD.noCourse} sub={course ? courseAbout(course) : COURSE_WORD.holes(draft.holes)} disabled={set} onClick={() => show(COURSE)} />
      <SettingsRow icon={ListChecks} title={GEAR_WORD.format} sub={how} disabled={set} onClick={() => show(FORMAT)} />
      {open === COURSE && !set && <PickCourse draft={draft} onChange={change} onDone={close} />}
      {open === FORMAT && !set && (
        <BottomSheet title={GEAR_WORD.format} onClose={close}>
          <Ways format={format} off={(id: GolfFormat) => !golfersFit(id, golfers.length)} onPick={(id) => id !== format && change({ ...draft, format: id })} />
          <Options draft={draft} golfers={golfers} lead={lead} onChange={change} />
        </BottomSheet>
      )}
    </>
  );
}

/** Strokes, for stroke play's players or a match's sides. Skins has none, and neither has a round with no course. */
export function HandicapsRow({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { draft, golfers, lead, giveStrokes } = useDraft();
  if (!draft.course || draft.format === "gtt_skins") return null;
  return (
    <SettingsRow icon={Scale} title={<>{GOLF_WORD.handicaps} <span className="type-input text-quiet">{GEAR_WORD.optional}</span></>} sub={GEAR_WORD.handicapsHint} open={open} onClick={onToggle}>
      <div className="p-3">
        {draft.format === "gtt_match_play" ? <MatchHandicap draft={draft} golfers={golfers} lead={lead} onChange={giveStrokes} /> : <Handicaps draft={draft} golfers={golfers} onChange={giveStrokes} />}
      </div>
    </SettingsRow>
  );
}
