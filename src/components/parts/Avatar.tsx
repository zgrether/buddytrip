import type { PersonMark } from "@/lib/storedNames";
import { PERSON_MARK_PATHS } from "./personMarks";

export interface Face {
  name: string;
  mark?: PersonMark | null;
  photo?: string | null;
}

/** `ds.avatar`: a person's photo, their line icon, or their first initial. `plain` is a name with no login: a white face. */
export function Avatar({ name, mark, photo, size = 28, plain = false }: Face & { size?: number; plain?: boolean }) {
  // An icon no longer in the set falls back to the initial (Zach, 15 Dec).
  const paths = mark ? PERSON_MARK_PATHS[mark] : undefined;
  const box = { width: size, height: size };
  if (photo) return <span aria-hidden="true" className="inline-flex shrink-0 rounded-full bg-cover bg-center" style={{ ...box, backgroundImage: `url(${JSON.stringify(photo)})` }} />;
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full ${size < 36 ? "type-chip" : "type-row-title"} ${plain ? "bg-card text-quiet shadow-[inset_0_0_0_1.5px_var(--color-float-line)]" : "bg-ink text-paper"}`} style={box}>
      {paths ? (
        <svg width={Math.round(size * 0.55)} height={Math.round(size * 0.55)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {paths.map((d) => <path key={d} d={d} />)}
        </svg>
      ) : (
        [...name][0]?.toUpperCase()
      )}
    </span>
  );
}
