import type { ComponentType, ReactNode } from "react";
import type { EntryPattern } from "@/lib/sheets/library";
import type { SheetCell } from "@/lib/sheets/cells";
import { CountUpPanel } from "./CountUpPanel";

/** What a sheet hands the panel that takes a round. It is mounted anew for each cell. */
export interface EntryPanelProps {
  cell: SheetCell;
  /** "Round 2", in the game's own word. */
  unit: string;
  who: string;
  /** The cell's score now. */
  held: number | null;
  /** What the cell would hold, to show while it's typed, and its words where a number won't do. Undefined: nothing typed. */
  onDraft: (draft: { value: number | null; text?: string } | undefined) => void;
  /** Something is open over the sheet: what's typed is saved, as when the phone is put away. */
  covered: boolean;
  onEnter: (cell: SheetCell, value: number | null) => void;
  onNext: () => void;
  /** At the right of the prompt line, while nothing is typed. */
  aside?: ReactNode;
  /** The scores aren't in yet: it's drawn, and takes nothing. `says` is what to tell someone who has been waiting. */
  waiting?: { says: string | null };
}

/** One panel for each entry pattern. The sheet picks from here and never asks which one it got. */
export const ENTRY_PANELS: Record<EntryPattern, ComponentType<EntryPanelProps>> = { count_up: CountUpPanel };
