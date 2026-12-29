import type { PersonMark } from "@/lib/storedNames";
import { Avatar } from "./Avatar";

export interface PeopleRow {
  id: string;
  name: string;
  mark?: PersonMark | null;
  photo?: string | null;
  /** One for each column. The last is what they're ordered by. */
  counts: number[];
}

/** `ds.people_table`: people, and what each has done, in columns. */
export function PeopleTable({ label, heads, rows }: { label: string; heads: string[]; rows: PeopleRow[] }) {
  const last = heads.length - 1;
  return (
    <table aria-label={label} className="block overflow-hidden rounded-[14px] bg-card px-3">
      <thead className="block">
        <tr className="flex min-h-8 items-center">
          <td className="flex-1" />
          {heads.map((h) => <th key={h} scope="col" className="w-16 text-center type-label text-quiet">{h}</th>)}
        </tr>
      </thead>
      <tbody className="-mx-3 block">
        {rows.map((r) => (
          <tr key={r.id} className="flex min-h-12 items-center border-t border-page px-3 first:border-t-0">
            <th scope="row" className="flex min-w-0 flex-1 items-center gap-2 text-left">
              <Avatar name={r.name} mark={r.mark} photo={r.photo} />
              <span className="truncate type-row-title">{r.name}</span>
            </th>
            {r.counts.map((n, i) => <td key={heads[i]} className={`w-16 text-center tabular-nums ${i === last ? "type-body-strong" : "type-body"}`}>{n}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
