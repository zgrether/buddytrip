import { GameGlyph } from "./GameGlyph";

/** `ds.quiet_card`: nothing is on. The dice are at rest, a little askew. */
export function QuietCard({ title, line }: { title: string; line: string }) {
  return (
    <div className="flex items-center gap-[11px] rounded-[14px] border-[1.5px] border-dashed border-line px-2.5 py-2">
      <span aria-hidden="true" className="flex size-11 shrink-0 -rotate-12 items-center justify-center rounded-xl bg-raised text-quiet"><GameGlyph name="any-game" size={22} /></span>
      <span className="flex flex-col gap-0.5">
        <span className="type-row-title">{title}</span>
        <span className="type-sub text-quiet">{line}</span>
      </span>
    </div>
  );
}
