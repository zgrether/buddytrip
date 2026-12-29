import { GEAR_WORD } from "@/lib/vocabulary";
import { Avatar } from "./Avatar";
import type { PickableFace } from "./PersonFace";
import { TextField } from "./TextField";

/** `ds.starts_at_rows`: the number each person who joins late starts at, in the same rows as golf's handicaps. */
export function StartsAtRows({ people, value, onChange }: { people: readonly PickableFace[]; value: (id: string) => string; onChange: (id: string, typed: string) => void }) {
  return (
    <ul className="shrink-0 overflow-hidden rounded-xl border-[1.5px] border-line bg-card">
      {people.map((p) => (
        <li key={p.id} className="flex min-h-[60px] items-center gap-2.5 border-b border-page px-3 py-1.5 last:border-b-0">
          <Avatar {...p} />
          <span className="min-w-0 flex-1 truncate type-row-title">{p.name}</span>
          <span className="w-24 shrink-0">
            <TextField
              aria-label={`${p.name}, ${GEAR_WORD.startsAt}`}
              inputMode="numeric"
              maxLength={6}
              autoComplete="off"
              className="text-right tabular-nums"
              value={value(p.id)}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => /^-?\d*$/.test(e.target.value) && onChange(p.id, e.target.value)}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
