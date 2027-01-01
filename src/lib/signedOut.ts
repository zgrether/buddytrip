import { currentPathAsNext } from "./nextPath";

/**
 * What happens to a page whose session ended while someone was in the middle of something (#1868): it stays, says so
 * above the button they pressed (`SignedOutSlot`), and what they typed is there again once they've signed in.
 */

// ── The card ───────────────────────────────────────────────────────────────

let over = false;
/** Where the card can go on what's drawn now, in the order they were drawn. Only the one nearest the button has it. */
let slots: { id: string; level: number }[] = [];
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((w) => w());

export const isSignedOut = () => over;
export function setSignedOut(next: boolean) {
  over = next;
  tell();
}
export function watchSignedOut(w: () => void) {
  watchers.add(w);
  return () => void watchers.delete(w);
}
export function addSlot(id: string, level: number) {
  slots = [...slots, { id, level }];
  tell();
  return () => {
    slots = slots.filter((s) => s.id !== id);
    tell();
  };
}
/** The highest, and of two as high the one drawn last. */
export const hasCard = (id: string) => over && slots.reduce((top, s) => (s.level >= top.level ? s : top), { id: "", level: -Infinity }).id === id;

const PICKED = ["hidden", "checkbox", "radio", "button", "submit", "range"];
/** Whether leaving would lose something: a sheet or a form is open, or a field has something in it. */
export function holdsWork(): boolean {
  if (typeof document === "undefined") return false;
  if (document.querySelector("[role=dialog]")) return true;
  return [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].some((f) => !PICKED.includes(f.type) && f.value.trim() !== "");
}

// ── What was typed ─────────────────────────────────────────────────────────
// Kept in memory, and written down only as they go to sign in: in this tab, for this account and this page. Emails of
// people going into a new crew are in it, so it goes the moment it's back, or when anyone else signs in (Zach, 31 Dec).

const KEPT = "pmdf.kept.v1";
interface Kept {
  account: string;
  path: string;
  /** The sheet that was open. */
  open: string | null;
  values: Record<string, unknown>;
}
interface Field {
  /** Undefined while it's as it was. */
  read: () => unknown;
  set: (value: unknown) => void;
}
const fields = new Map<string, Field>();
/** Brought back, for a field that isn't drawn yet. */
const waiting: Record<string, unknown> = {};

export function addField(name: string, field: Field) {
  fields.set(name, field);
  delete waiting[name];
  return () => {
    if (fields.get(name) !== field) return;
    fields.delete(name);
    // Closed with the session over: nothing in it could be saved, so it's there when it's opened again.
    const left = over ? field.read() : undefined;
    if (left !== undefined) waiting[name] = left;
  };
}
export const waitingFor = (name: string) => waiting[name];
/** Puts it back in its field, now or when that is drawn. */
export function putBack(values: Record<string, unknown>) {
  for (const [name, value] of Object.entries(values)) {
    const field = fields.get(name);
    if (field) field.set(value);
    else waiting[name] = value;
  }
}

const here = () => window.location.pathname + window.location.search;

/** The Sign in button on the card. `open`: the sheet that is. */
export function signInAgain(account: string | undefined, open: string | null) {
  const values = { ...waiting };
  for (const [name, { read }] of fields) {
    const value = read();
    if (value !== undefined) values[name] = value;
  }
  try {
    if (account && (open || Object.keys(values).length)) sessionStorage.setItem(KEPT, JSON.stringify({ account, path: here(), open, values } satisfies Kept));
  } catch {
    // Storage is off or full: they come back to an empty form.
  }
  const next = currentPathAsNext();
  window.location.assign(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
}

const SIGNING_IN = /^\/(login|welcome|auth)(\/|$)/;
/** On every page, once it's known who is signed in. Null is nobody. `reopen`: opens the sheet that was. */
export function bringBack(account: string | null, reopen: (name: string) => void) {
  let kept: Kept | null = null;
  try {
    kept = JSON.parse(sessionStorage.getItem(KEPT) ?? "null") as Kept | null;
  } catch {
    // Unreadable, so there is nothing to bring back.
  }
  if (!kept) return;
  const theirs = account === null || account === kept.account;
  const onTheWay = SIGNING_IN.test(window.location.pathname) || (account === null && here() === kept.path);
  if (theirs && onTheWay) return;
  try {
    sessionStorage.removeItem(KEPT);
  } catch {
    return;
  }
  if (account !== kept.account || here() !== kept.path) return;
  putBack(kept.values);
  if (kept.open) reopen(kept.open);
}
