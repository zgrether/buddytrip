/** `ds.skins_line`: what the hole on screen is worth, and which ties made it so. */
export function SkinsLine({ title, sub }: { title: string; sub?: string }) {
  return (
    <div role="status" className="flex shrink-0 flex-col gap-0.5 rounded-xl border-[1.5px] border-line bg-card px-3.5 py-2.5">
      <p className="type-row-title">{title}</p>
      {sub && <p className="type-sub text-quiet">{sub}</p>}
    </div>
  );
}
