import type { ReactNode } from "react";
import { PlayFrame } from "@/components/play/PlayFrame";

/** The rebuild's own screens. */
export default function PlayLayout({ children }: { children: ReactNode }) {
  return <PlayFrame>{children}</PlayFrame>;
}
