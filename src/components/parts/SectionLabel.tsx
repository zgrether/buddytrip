import type { ReactNode } from "react";

/** `ds.section_label`, and `ds.pick_head` with its one line under it. */
export function SectionLabel({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h2 className="type-section text-quiet">{children}</h2>
      {hint && <p className="type-sub text-quiet">{hint}</p>}
    </div>
  );
}
