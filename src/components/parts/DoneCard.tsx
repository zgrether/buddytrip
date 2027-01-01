import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { TileCard } from "./ResultCard";

/**
 * `ds.done_card`: something is done, and there is something to do or read next. It's the only thing on its sheet or page,
 * never above fields somebody is still using. With nothing next it's a toast. It's read out when it appears. `children`: one small outlined button.
 */
export function DoneCard({ icon: Icon, title, sub, children }: { icon: LucideIcon; title: string; sub: string; children?: ReactNode }) {
  return <TileCard says tile="bg-mine text-pen-text" icon={<Icon size={26} />} title={title} sub={sub}>{children}</TileCard>;
}
