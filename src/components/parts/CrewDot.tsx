import { CREW_COLORS, type CrewColor, type CrewMark } from "@/lib/storedNames";
import { CREW_MARK_PATHS } from "./crewMarks";

/** A crew's color, or the gray every archived or deleted one has in its place. */
export type CrewLook = CrewColor | "ended";
export const crewVar = (look: CrewLook) => (look === "ended" ? "var(--color-band-quiet)" : `var(--color-crew-${look})`);

/** Tailwind finds a class only where it's written out. */
const FILL: Record<CrewLook, string> = {
  ended: "bg-band-quiet",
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
export function CrewDot({ color, mark, size = 30 }: { color: CrewLook; mark: CrewMark; size?: number }) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full ${color === "ended" ? "text-ink" : "text-card"} ${FILL[color]}`} style={{ width: size, height: size }}>
      <Mark mark={mark} size={Math.round(size * 0.55)} />
    </span>
  );
}

/** `ds.no_crew_dot`, as a picture and not a button. */
export const NoCrewDot = ({ size = 30, plus = false }: { size?: number; /** It opens Which crew? */ plus?: boolean }) => (
  <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center rounded-full border-2 border-dashed border-faint text-faint" style={{ width: size, height: size }}>
    {/* art: the + is drawn, and sized to its circle */}
    {plus && <svg width="9" height="9" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2.4"><path d="M8 1v14M1 8h14" /></svg>}
  </span>
);

/** `ds.color_row`: a crew's color, one of the nine. */
export function CrewColors({ label, value, onPick }: { label: string; value: CrewColor; onPick: (color: CrewColor) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="-mx-1 flex justify-between">
      {(["default", ...CREW_COLORS.filter((c) => c !== "default")] as const).map((c) => (
        <button key={c} type="button" role="radio" aria-checked={c === value} aria-label={c} onClick={() => onPick(c)} className="flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center">
          <span aria-hidden="true" className={`size-[34px] shrink-0 rounded-full ${FILL[c]}`} style={c === value ? { boxShadow: `0 0 0 2px var(--color-page), 0 0 0 4px var(--color-crew-${c})` } : undefined} />
        </button>
      ))}
    </div>
  );
}

/** The crew's color along the top of a band (`ds.header_band`'s strip). */
export const CrewStrip = ({ color }: { color: CrewLook }) => <div aria-hidden="true" className={`h-[5px] ${FILL[color]}`} />;
