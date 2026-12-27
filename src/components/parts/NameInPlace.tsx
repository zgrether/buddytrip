"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";

const LONGEST = 80;

/** A name with its pencil: tap it and type. An emptied one goes back to `fallback`. Escape leaves it as it was. */
export function NameInPlace({ value, fallback, label, look, onChange }: { value: string; fallback: string; label: string; look: "type-step" | "type-headline"; onChange: (name: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  if (typed === null) {
    return (
      <button type="button" onClick={() => setTyped(value)} aria-label={`${label}: ${value || fallback}`} className="flex min-h-8 min-w-0 cursor-pointer items-center gap-2 text-left">
        <span className={`line-clamp-2 min-w-0 break-words ${look}`}>{value || fallback}</span>
        <Pencil aria-hidden="true" size={16} className="shrink-0 opacity-70" />
      </button>
    );
  }
  const done = () => {
    setTyped(null);
    if (typed.trim() !== value) onChange(typed.trim());
  };
  return (
    <input
      autoFocus
      aria-label={label}
      value={typed}
      placeholder={fallback}
      maxLength={LONGEST}
      autoComplete="off"
      enterKeyHint="done"
      onChange={(e) => setTyped(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key !== "Escape") return;
        // Its own, and not the dialog's it may be in.
        e.preventDefault();
        setTyped(null);
      }}
      className={`min-h-8 w-full min-w-0 border-b-2 border-pen bg-transparent outline-none placeholder:text-faint ${look}`}
    />
  );
}
