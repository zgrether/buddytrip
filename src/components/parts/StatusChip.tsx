import type { ReactNode } from "react";

const LOOK = {
  waiting: "border-waiting-line bg-waiting-wash text-waiting-text",
  danger: "border-danger-line bg-danger-wash text-danger-text",
} as const;

/** `ds.status`: a word about a state, as text on a faint wash with an outline. Never a solid fill. */
export function StatusChip({ kind, children }: { kind: keyof typeof LOOK; children: ReactNode }) {
  return <span className={`inline-flex min-h-6 items-center rounded-xl border-[1.5px] px-[9px] py-0.5 type-chip ${LOOK[kind]}`}>{children}</span>;
}
