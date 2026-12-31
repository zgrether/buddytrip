import { Delete } from "lucide-react";
import type { ReactNode } from "react";
import { ENTER_IS_NEXT } from "@/lib/enterKey";
import type { GolfKey } from "@/lib/golfEntry";
import type { KeypadKey } from "@/lib/sheets/typing";
import { GOLF_WORD, SHEET_WORD } from "@/lib/vocabulary";

const KEY = "flex min-h-12 cursor-pointer touch-manipulation items-center justify-center rounded-[10px] select-none";
const DIGIT = `${KEY} border-[1.5px] border-line bg-card type-score active:bg-raised`;
const SIDE = `${KEY} border-[1.5px] border-line bg-raised active:bg-line`;

/**
 * `ds.keypad`, for every sheet but golf: the digits, the shortcuts on their left and the arithmetic on their right.
 * It keeps its phone width everywhere, and no key is ever disabled. `inert`, for the
 * moment before the scores are in, looks the same and takes no taps.
 */
export function Keypad({ onPress, inert }: { onPress: (key: KeypadKey) => void; inert?: boolean }) {
  const key = (k: KeypadKey, label: string, face: ReactNode, look: string) => (
    <button type="button" aria-label={label} className={look} onClick={() => onPress(k)}>{face}</button>
  );
  const digit = (d: KeypadKey) => key(d, d, d, DIGIT);
  const shortcut = (k: KeypadKey, label: string, face: string) => key(k, label, face, `${SIDE} type-chip`);
  const sign = (k: KeypadKey, label: string, face: string) => key(k, label, face, `${SIDE} type-score`);
  return (
    <div role="group" aria-label="Keypad" {...ENTER_IS_NEXT} inert={inert} className="mx-auto grid w-full max-w-[366px] grid-cols-[2fr_3fr_3fr_3fr_2fr] gap-1.5">
      {shortcut("+1", "Add 1", "+1")}{digit("1")}{digit("2")}{digit("3")}{sign("+", "Plus", "+")}
      {shortcut("-1", "Take away 1", "\u22121")}{digit("4")}{digit("5")}{digit("6")}{sign("-", "Minus", "\u2212")}
      <span />{digit("7")}{digit("8")}{digit("9")}{sign("=", "Equals", "=")}
      <span />{key("back", "Delete", <Delete aria-hidden="true" size={22} />, DIGIT)}{digit("0")}
      {key("next", SHEET_WORD.next, SHEET_WORD.next, `${KEY} bg-pen text-on-pen type-button active:opacity-80`)}<span />
    </div>
  );
}

/**
 * `ds.keypad(golf=True)`: 10+ where 0 is, no arithmetic, and the score already in the box is marked. The digits sit
 * where every other sheet has them. `nextHole`: everyone is in, so Next leaves the hole and says so.
 */
export function GolfKeypad({ onPress, chosen, nextHole, inert }: { onPress: (key: GolfKey) => void; chosen: number | null; nextHole?: boolean; inert?: boolean }) {
  const next = nextHole ? GOLF_WORD.nextHole : SHEET_WORD.next;
  const key = (k: GolfKey, label: string, face: ReactNode, look: string, on?: boolean) => (
    <button type="button" aria-label={label} aria-pressed={on} className={look} onClick={() => onPress(k)}>{face}</button>
  );
  const pick = (k: GolfKey, on: boolean, type: string) => key(k, k, k, `${KEY} ${type} ${on ? "bg-chosen shadow-[inset_0_0_0_2px_var(--color-pen-text)]" : "border-[1.5px] border-line bg-card active:bg-raised"}`, on);
  const digit = (d: GolfKey) => pick(d, chosen === Number(d), "type-score");
  const shortcut = (k: GolfKey, label: string, face: string) => key(k, label, face, `${SIDE} type-chip`);
  return (
    <div role="group" aria-label="Keypad" {...ENTER_IS_NEXT} inert={inert} className="mx-auto grid w-full max-w-[366px] grid-cols-[2fr_3fr_3fr_3fr_2fr] gap-1.5">
      {shortcut("+1", "Add 1", "+1")}{digit("1")}{digit("2")}{digit("3")}<span />
      {shortcut("-1", "Take away 1", "\u22121")}{digit("4")}{digit("5")}{digit("6")}<span />
      <span />{digit("7")}{digit("8")}{digit("9")}<span />
      <span />{key("back", "Delete", <Delete aria-hidden="true" size={22} />, DIGIT)}{pick("10+", chosen !== null && chosen >= 10, "type-chip")}
      {key("next", next, next, `${KEY} whitespace-nowrap bg-pen text-on-pen ${nextHole ? "type-chip" : "type-button"} active:opacity-80`)}<span />
    </div>
  );
}
