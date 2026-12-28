"use client";

import { useState } from "react";

export const CODE_LENGTH = 6;

/**
 * `ds.code_field`: six boxes, and one real field over them, so a paste and the phone's own suggestion both fill all six.
 */
export function CodeField({ label, value, onChange, busy = false, invalid = false }: { label: string; value: string; onChange: (digits: string) => void; /** Being checked: it keeps the keyboard up, and takes no typing. */ busy?: boolean; invalid?: boolean }) {
  const [focused, setFocused] = useState(false);
  return (
    <div className="relative">
      <div aria-hidden="true" className="flex gap-2">
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <span key={i} className={`flex h-14 flex-1 items-center justify-center rounded-xl type-score ${focused && !busy && i === Math.min(value.length, CODE_LENGTH - 1) ? "bg-chosen shadow-[inset_0_0_0_2px_var(--color-pen-text)]" : "bg-card shadow-[inset_0_0_0_1.5px_var(--color-line)]"}`}>
            {value[i]}
          </span>
        ))}
      </div>
      <input
        autoFocus
        aria-label={label}
        aria-invalid={invalid}
        inputMode="numeric"
        autoComplete="one-time-code"
        enterKeyHint="done"
        readOnly={busy}
        value={value}
        // No maxLength: it would cut "123 456" short before the space is taken out.
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="absolute inset-0 size-full cursor-text opacity-0"
      />
    </div>
  );
}
