"use client";

import { useEffect, useRef, useState } from "react";
import { EntryLine } from "@/components/parts/EntryLine";
import { Keypad } from "@/components/parts/Keypad";
import { scoreText } from "@/components/parts/scoreText";
import { SHEET_KEYS_WORD } from "@/lib/vocabulary";
import { NOTHING, press, sumOf, valueOf, type KeypadKey, type Typed } from "@/lib/sheets/typing";
import type { EntryPanelProps } from "./entryPanels";

/** How long after the last +1 or −1 the count is saved, so counting to 20 is one save and not twenty. */
const COUNTED_MS = 1000;
const FROM_KEYBOARD: Record<string, KeypadKey> = { "+": "+", "-": "-", "=": "=", Enter: "next", Backspace: "back" };

/** The number each player scored this round, on the keypad. */
export function CountUpPanel({ cell, unit, who, held, onDraft, onEnter, onNext }: EntryPanelProps) {
  const [{ typed, counting }, show] = useState({ typed: NOTHING, counting: false });
  /** The same, for what runs after the cell has gone. */
  const unsettled = useRef<Typed>(NOTHING);
  const type = (next: Typed, byOnes = false) => {
    unsettled.current = next;
    show({ typed: next, counting: byOnes });
    onDraft(next.length ? (valueOf(next) ?? held) : undefined);
  };
  /** Puts what's typed in the cell. */
  const settle = () => {
    const value = valueOf(unsettled.current);
    if (value !== null && value !== held) onEnter(cell, value);
  };

  const onPress = (key: KeypadKey) => {
    if (key === "next" || key === "=") {
      settle();
      type(NOTHING);
      if (key === "next") onNext();
    } else if (key !== "back") type(press(typed, key, held), key === "+1" || key === "-1");
    else if (typed.length) type(typed.slice(0, -1));
    else if (held !== null) onEnter(cell, null);
  };
  const undo = () => type(NOTHING);

  const latest = useRef({ settle, onPress, undo });
  useEffect(() => {
    latest.current = { settle, onPress, undo };
  });
  // Tapping another cell, leaving the sheet or putting the phone away keeps what was typed.
  useEffect(() => {
    const save = () => latest.current.settle();
    const away = () => document.visibilityState === "hidden" && save();
    document.addEventListener("visibilitychange", away);
    window.addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("visibilitychange", away);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, []);

  const sum = sumOf(typed);
  useEffect(() => {
    if (!counting) return;
    const timer = setTimeout(() => latest.current.settle(), COUNTED_MS);
    return () => clearTimeout(timer);
  }, [counting, typed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("[role=dialog]") || (e.target as HTMLElement).closest?.("input, textarea, select")) return;
      if (e.key === "Escape") return latest.current.undo();
      const key = /^\d$/.test(e.key) ? (e.key as KeypadKey) : FROM_KEYBOARD[e.key];
      if (!key) return;
      e.preventDefault();
      latest.current.onPress(key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <EntryLine unit={unit} who={who} right={sum && (
        <span className="flex min-w-0 justify-end overflow-hidden whitespace-nowrap type-score text-quiet" data-testid="sum">
          {sum.map((n, i) => (i === 0 ? scoreText(n) : ` ${n < 0 ? "\u2212" : "+"} ${Math.abs(n)}`)).join("")} =&nbsp;<span className="text-ink">{scoreText(valueOf(typed)!)}</span>
        </span>
      )} />
      <Keypad onPress={onPress} />
      <dl className="mx-auto mt-2 hidden w-full max-w-[366px] flex-col gap-2 lg:flex">
        {SHEET_KEYS_WORD.map(([key, does]) => (
          <div key={key} className="flex items-center gap-1.5">
            <dt className="min-w-[22px] rounded-md border border-b-2 border-line bg-card px-1.5 py-0.5 text-center type-meta">{key}</dt>
            <dd className="type-sub text-quiet">{does}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
