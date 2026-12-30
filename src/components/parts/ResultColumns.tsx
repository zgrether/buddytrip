import Link from "next/link";
import { InReview } from "./InReview";

export interface ResultCell {
  text: string;
  won: boolean;
}
export interface ResultRow {
  id: string;
  href: string;
  name: string;
  /** The day, and who won when they have no column. */
  line: string;
  /** One for each person. Null: they didn't play. */
  cells: (ResultCell | null)[];
  /** Open for corrections: the badge stands in for every cell. */
  inReview: boolean;
  /** All of it, for a screen reader. */
  says: string;
  onPress?: () => void;
  onOpen?: () => void;
}

/** `ds.result_columns`: finished games, and what each person came in with. Gold is only ever the winner. */
export function ResultColumns({ people, rows }: { people: { id: string; name: string }[]; rows: ResultRow[] }) {
  const grid = { gridTemplateColumns: `minmax(0, 1fr) repeat(${people.length}, 58px)` };
  return (
    <div className="overflow-hidden rounded-[14px] bg-card">
      <div aria-hidden="true" className="grid items-end border-b-[1.5px] border-ink px-3 pt-2.5 pb-1.5" style={grid}>
        <span />
        {people.map((p) => <span key={p.id} className="truncate px-0.5 text-center type-label">{p.name}</span>)}
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.id} className="border-t border-page first:border-t-0">
            <Link href={r.href} prefetch={false} onPointerDown={r.onPress} onNavigate={r.onOpen} aria-label={r.says} className="grid min-h-[50px] items-center px-3 py-1" style={grid}>
              <span className="flex min-w-0 flex-col pr-1">
                <span className="line-clamp-2 break-words type-row-title">{r.name}</span>
                <span className="type-meta text-quiet">{r.line}</span>
              </span>
              {r.inReview ? <span className="col-[2/-1] flex justify-center"><InReview /></span> : r.cells.map((c, i) => (
                <span key={people[i].id} className="flex justify-center tabular-nums">
                  {c && <span className={c.won ? "min-w-10 rounded-lg bg-won px-1.5 py-[3px] text-center type-body-strong text-on-won" : "type-body"}>{c.text}</span>}
                </span>
              ))}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
