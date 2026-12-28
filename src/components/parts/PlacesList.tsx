import { useId } from "react";
import { Avatar } from "./Avatar";
import type { PickableFace } from "./PersonFace";

type Medal = 1 | 2 | 3;
const metal = (place: Medal, shade: "" | "-light" | "-deep" = "") => `var(--color-medal-${place}${shade})`;
/** The rosette's scallops: twelve on a ring, behind its face. */
const LOBES = Array.from({ length: 12 }, (_, i) => {
  const turn = (i / 12) * Math.PI * 2;
  return { cx: +(12 + Math.cos(turn) * 9.4).toFixed(2), cy: +(11 + Math.sin(turn) * 9.4).toFixed(2) };
});

/** `ds.place_ribbon`: 1st, 2nd or 3rd of something that's over. */
export function PlaceRibbon({ place }: { place: Medal }) {
  const face = `ribbon${useId().replace(/\W/g, "")}`;
  return (
    <svg width={24} height={32} viewBox="0 0 24 32" aria-hidden="true" className="block shrink-0">
      <defs>
        <linearGradient id={face} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={metal(place, "-light")} />
          <stop offset="1" stopColor={metal(place)} />
        </linearGradient>
      </defs>
      <path d="M16.5 15 L12 18.5 L14.5 31 L16.6 28.6 L19.5 30.6 Z" fill={metal(place, "-deep")} />
      <path d="M7.5 15 L12 18.5 L9.5 31 L7.4 28.6 L4.5 30.6 Z" fill={metal(place)} />
      <circle cx={12} cy={11} r={9.4} fill={metal(place)} />
      {LOBES.map((l, i) => <circle key={i} {...l} r={2.3} fill={metal(place)} />)}
      <circle cx={12} cy={11} r={7.6} fill={`url(#${face})`} stroke={metal(place, "-deep")} strokeWidth={0.9} />
      <text x={12} y={11} textAnchor="middle" dominantBaseline="central" className="type-label" fill={metal(place, "-deep")}>{place}</text>
    </svg>
  );
}

/** `ds.places_list`: a finished round, best first. Ties share a place, and someone who didn't finish has none. */
export function PlacesList({ rows }: { rows: readonly { face: PickableFace; place: number | null; /** "+9". */ note: string | null; score: string | null }[] }) {
  return (
    <ol className="shrink-0 overflow-hidden rounded-xl border-[1.5px] border-line bg-card">
      {rows.map(({ face, place, note, score }) => (
        <li key={face.id} className="flex min-h-14 items-center gap-2.5 border-b border-page px-3 last:border-b-0">
          <span className="flex w-[26px] shrink-0 justify-center">
            {place !== null && (place <= 3 ? <PlaceRibbon place={place as Medal} /> : <span aria-hidden="true" className="flex size-[22px] items-center justify-center rounded-sm border-[1.5px] border-quiet type-label text-quiet">{place}</span>)}
            {place !== null && <span className="sr-only">{place}. </span>}
          </span>
          <Avatar {...face} />
          <span className="min-w-0 flex-1 truncate type-row-title">{face.name}</span>
          {note && <span className="shrink-0 type-sub text-quiet">{note}</span>}
          {score !== null && <span className="min-w-[34px] shrink-0 text-right type-score">{score}</span>}
        </li>
      ))}
    </ol>
  );
}
