/**
 * What the keypad's keys do (SCORE_SHEET_PATTERNS.md, The keypad). No React in it.
 *
 * Typing is a line of text, "10+15", and ⌫ takes the last character off it, however it got there.
 */

export type KeypadKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "+1" | "-1" | "+" | "-" | "=" | "back" | "next";
/** Null: nothing typed, and the cell shows its score. "": emptied. */
export type Typed = string | null;

/** As the server takes it. */
const MOST = 99_999;
const pieces = (typed: Typed) => (typed?.match(/[+-]?\d+/g) ?? []).map(Number);

/** What it comes to, or null with no number in it. A sign with nothing after it is ignored. */
export function valueOf(typed: Typed): number | null {
  const all = pieces(typed);
  return all.length ? all.reduce((a, b) => a + b, 0) : null;
}

/** The sum as it's typed, "10 + 15", from its first sign on. */
export const sumText = (typed: Typed): string | null =>
  typed && /\d[+-]/.test(typed) ? typed.replace(/(\d)([+-])/g, "$1 $2 ").trim().replaceAll("-", "\u2212") : null;

/** What the cell holds after it: undefined leaves it as it was, and null empties it. */
export const entryOf = (typed: Typed): number | null | undefined => (typed === "" ? null : (valueOf(typed) ?? undefined));

/** `held` is the cell's score, which ⌫, + and the shortcuts carry on from when nothing is typed. */
export function press(typed: Typed, key: Exclude<KeypadKey, "=" | "next">, held: number | null): Typed {
  const next = typeText(typed, key, held);
  return Math.abs(valueOf(next) ?? 0) > MOST ? typed : next;
}

function typeText(typed: Typed, key: string, held: number | null): Typed {
  const text = typed ?? "";
  const shown = typed ?? (held === null ? "" : String(held));
  if (key === "back") return shown === "" ? typed : shown.slice(0, -1);
  if (key === "+1" || key === "-1") {
    const midSum = /\d[+-]/.test(text);
    return midSum ? text.replace(/[+-]$/, "") + key : String((valueOf(shown) ?? 0) + Number(key));
  }
  if (key === "-") return text.replace(/[+-]$/, "") + "-";
  if (key === "+") return /\d/.test(shown) ? shown.replace(/[+-]$/, "") + "+" : typed;
  return text.replace(/(^|[+-])0$/, "$1") + key;
}
