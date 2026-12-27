/**
 * What the keypad's keys do (SCORE_SHEET_PATTERNS.md, The keypad). No React in it.
 *
 * What's typed is a list of steps, one for each key pressed, so ⌫ takes back one press whatever it did.
 */

export type KeypadKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "+1" | "-1" | "+" | "-" | "=" | "back" | "next";
/** Each step is all that was typed by then: "", "10", "10+", "10+15". */
export type Typed = readonly string[];
export const NOTHING: Typed = [];

/** As the server takes it. */
const MOST = 99_999;
const textOf = (typed: Typed) => typed.at(-1) ?? "";
const pieces = (text: string) => (text.match(/[+-]?\d+/g) ?? []).map(Number);

/** What it comes to, or null with no number typed. A sign with nothing after it is ignored. */
export function valueOf(typed: Typed): number | null {
  const all = pieces(textOf(typed));
  return all.length ? all.reduce((a, b) => a + b, 0) : null;
}
/** The pieces, once there is more than one. */
export const sumOf = (typed: Typed): number[] | null => {
  const all = pieces(textOf(typed));
  return all.length > 1 ? all : null;
};

/** `held` is the cell's score, which + and the shortcuts carry on from when nothing is typed. */
export function press(typed: Typed, key: Exclude<KeypadKey, "=" | "back" | "next">, held: number | null): Typed {
  const text = textOf(typed);
  const next = typeText(text, key, held);
  const value = valueOf([next]);
  return next === text || (value !== null && Math.abs(value) > MOST) ? typed : [...typed, next];
}

function typeText(text: string, key: string, held: number | null): string {
  const open = text.replace(/[+-]$/, ""); // without a sign that has no number yet
  if (key === "+1" || key === "-1") {
    const midSum = /\d[+-]/.test(text);
    return midSum ? open + key : String((valueOf([text]) ?? held ?? 0) + Number(key));
  }
  if (key === "-") return open + "-";
  if (key === "+") return open ? open + "+" : text === "" && held !== null ? `${held}+` : "";
  return text.replace(/(^|[+-])0$/, "$1") + key;
}
