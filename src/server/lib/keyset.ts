/**
 * Paging a list by its last row (P1-22). The next page starts after that row in the list's own index, so it costs
 * the same however far down it is, and a row added meanwhile neither repeats nor hides another.
 *
 * Every list is ordered by one column and then by `id`, or what stands for it, which settles ties. A null in the column has its place
 * too: last where the column goes up, first where it goes down, as Postgres orders them.
 */

/** Where a page ended: that row's value in the list's column, and its id. */
export interface After<V> {
  value: V;
  id: string;
}

/** A value inside a PostgREST filter, quoted so a name with a comma or a bracket stays a name. */
const quoted = (value: string | number) => `"${String(value).replace(/[\\"]/g, "\\$&")}"`;

/** For `.or()`: the rows that come after `last`. */
export function rowsAfter(column: string, direction: "up" | "down", last: After<string | number | null>, idColumn = "id"): string {
  if (last.value === null) {
    const sameNull = `and(${column}.is.null,${idColumn}.gt.${last.id})`;
    return direction === "up" ? sameNull : `${sameNull},${column}.not.is.null`;
  }
  const value = quoted(last.value);
  const later = `${column}.${direction === "up" ? "gt" : "lt"}.${value},and(${column}.eq.${value},${idColumn}.gt.${last.id})`;
  return direction === "up" ? `${later},${column}.is.null` : later;
}

/** For `.ilike()`: the text anywhere in the column, and none of its characters a wildcard. */
export function contains(text: string): string {
  // PostgREST reads `*` as `%` and has no way to escape it, so it matches any one character.
  return `%${text.replace(/[\\%_]/g, "\\$&").replace(/\*/g, "_")}%`;
}

/** Ask for one row more than the page, and this says whether there is another page. */
export function pageOf<T extends { id: string }, V>(rows: T[], limit: number, value: (row: T) => V): { page: T[]; next: After<V> | null } {
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return { page, next: rows.length > limit && last ? { value: value(last), id: last.id } : null };
}
