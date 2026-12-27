import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { CREW_MARK_PATHS } from "./crewMarks";

/** Tailwind finds a class only where it's written out. */
const FILL: Record<CrewColor, string> = {
  red: "bg-crew-red",
  orange: "bg-crew-orange",
  ochre: "bg-crew-ochre",
  lime: "bg-crew-lime",
  green: "bg-crew-green",
  blue: "bg-crew-blue",
  purple: "bg-crew-purple",
  pink: "bg-crew-pink",
  default: "bg-crew-default",
};

function Mark({ mark, size }: { mark: CrewMark; size: number }) {
  // A mark no longer in the set never breaks a crew: it falls back to the brand's (Zach, 15 Dec).
  const paths = mark === "pmdf" ? undefined : CREW_MARK_PATHS[mark];
  if (paths) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
        {paths.map((d) => <path key={d} d={d} />)}
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="90 95 820 820">
      <g transform="translate(75.8 684.4) scale(0.5917)">
        <path fill="currentColor" d="M45 0V-688H283Q350 -688 390 -660Q429 -632 446 -582Q464 -532 464 -465Q464 -396 444 -343Q425 -290 386 -260Q346 -230 283 -230H198V0ZM198 -357H251Q284 -357 297 -386Q310 -414 310 -459Q310 -493 304 -516Q299 -538 286 -549Q272 -560 248 -560H198Z" />
        <path fill="none" stroke="currentColor" strokeWidth="85" strokeLinecap="round" d="M757 54C816 37 944 63 1088 50S1344 37 1387 54" />
      </g>
    </svg>
  );
}

/** `ds.dot`: a crew, as its color with its mark. */
export function CrewDot({ color, mark, size = 30 }: { color: CrewColor; mark: CrewMark; size?: number }) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full text-card ${FILL[color]}`} style={{ width: size, height: size }}>
      <Mark mark={mark} size={Math.round(size * 0.55)} />
    </span>
  );
}

/** `ds.no_crew_dot`, as a picture and not a button. */
export const NoCrewDot = ({ size = 30 }: { size?: number }) => <span aria-hidden="true" className="inline-flex shrink-0 rounded-full border-2 border-dashed border-faint" style={{ width: size, height: size }} />;

/** The crew's color along the top of a band (`ds.header_band`'s strip). */
export const CrewStrip = ({ color }: { color: CrewColor }) => <div aria-hidden="true" className={`h-[5px] ${FILL[color]}`} />;
