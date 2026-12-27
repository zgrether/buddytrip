/** `ds.changes_card`: a finished game's scores are open to change. */
export function ChangesCard({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="flex shrink-0 flex-col gap-0.5 rounded-xl border border-waiting-line bg-waiting-wash px-3.5 py-3 text-waiting-text">
      <h2 className="type-body-strong">{title}</h2>
      <p className="type-sub">{sub}</p>
    </div>
  );
}
