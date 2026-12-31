"use client";

import { useEffect, useRef, useState } from "react";
import { addField, waitingFor } from "@/lib/signedOut";

/**
 * `useState` for something typed or picked that isn't saved yet: still there after signing in again, when the session
 * ended first (#1868). `name` is its own on the page. The third is whether it was just brought back.
 */
export function useKept<T>(name: string, initial: T | (() => T)) {
  const [first] = useState(initial);
  const [brought, bring] = useState(() => waitingFor(name) !== undefined);
  const [value, set] = useState<T>(() => (waitingFor(name) as T | undefined) ?? first);
  const now = useRef({ value, brought });
  useEffect(() => {
    now.current = { value, brought };
  });
  useEffect(() => addField(name, {
    // Brought back, it still isn't saved, whatever the field began with.
    read: () => (!now.current.brought && JSON.stringify(now.current.value) === JSON.stringify(first) ? undefined : now.current.value),
    set: (v) => {
      set(v as T);
      bring(true);
    },
  }), [name, first]);
  return [value, set, brought] as const;
}
