"use client";

import { useSyncExternalStore } from "react";
import type { FreeSheet } from "@/lib/freeSheet";

/** The free sheet, kept on this phone. */
const KEY = "pmdf.free-sheet.v1";
/** Undefined until it's been read. Kept here too, so a browser that won't store anything still holds it until a refresh. */
let held: FreeSheet | null | undefined;
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((w) => w());

function read(): FreeSheet | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as FreeSheet | null;
    return kept?.gameId && kept.players?.length && Array.isArray(kept.scores) ? kept : null;
  } catch {
    return null;
  }
}
export const heldFreeSheet = () => (held === undefined ? (held = read()) : held);

/** Null: it's gone from this phone. */
export function keepFreeSheet(sheet: FreeSheet | null) {
  held = sheet;
  try {
    if (sheet) localStorage.setItem(KEY, JSON.stringify(sheet));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is off or full: `held` has it until this page goes.
  }
  tell();
}

function watch(w: () => void) {
  // Another tab changed it.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    held = undefined;
    tell();
  };
  watchers.add(w);
  window.addEventListener("storage", onStorage);
  return () => {
    watchers.delete(w);
    window.removeEventListener("storage", onStorage);
  };
}

/** Undefined on the server, and until the page is awake. */
export const useFreeSheet = () => useSyncExternalStore<FreeSheet | null | undefined>(watch, heldFreeSheet, () => undefined);
