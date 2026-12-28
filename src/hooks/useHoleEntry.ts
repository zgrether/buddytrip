"use client";

import { useEffect, useRef, useState } from "react";
import type { EntryValue } from "@/lib/entryOrder";

/** How long after the last tap the hole's scores are sent (P0-105): long enough to put a wrong key right. */
const SEND_AFTER_MS = 3000;

/**
 * What was tapped in on one hole and not sent yet. There is no OK step (P0-105): they go when the person leaves the
 * hole, or three seconds after the last tap, and also when something opens over it or the phone is put away.
 * `send` gets each one once.
 */
export function useHoleEntry({ covered, send }: { covered: boolean; send: (unitId: string, hole: string, value: EntryValue | null) => void }) {
  const [tapped, setTapped] = useState<{ hole: string; values: Readonly<Record<string, EntryValue | null>> }>({ hole: "", values: {} });
  /** The same, for what runs after the screen has gone. */
  const waiting = useRef(tapped);
  const latest = useRef(send);
  useEffect(() => {
    latest.current = send;
  });

  const keep = (next: typeof tapped) => {
    waiting.current = next;
    setTapped(next);
  };
  const sendAll = () => {
    const { hole, values } = waiting.current;
    waiting.current = { hole, values: {} };
    for (const [unitId, value] of Object.entries(values)) latest.current(unitId, hole, value);
    setTapped(waiting.current);
  };

  const sending = useRef(sendAll);
  useEffect(() => {
    sending.current = sendAll;
  });
  useEffect(() => {
    if (!Object.keys(tapped.values).length) return;
    const timer = setTimeout(() => sending.current(), SEND_AFTER_MS);
    return () => clearTimeout(timer);
  }, [tapped]);
  useEffect(() => {
    if (covered) sending.current();
  }, [covered]);
  useEffect(() => {
    const now = () => sending.current();
    const away = () => document.visibilityState === "hidden" && now();
    document.addEventListener("visibilitychange", away);
    window.addEventListener("pagehide", now);
    return () => {
      document.removeEventListener("visibilitychange", away);
      window.removeEventListener("pagehide", now);
      now();
    };
  }, []);

  return {
    /** By whose it is: a player, a side, a match or a skins group. Only ever for the hole last tapped on. */
    tapped,
    tap: (unitId: string, hole: string, value: EntryValue | null) => {
      if (waiting.current.hole !== hole) sendAll();
      keep({ hole, values: { ...waiting.current.values, [unitId]: value } });
    },
    sendAll,
  };
}
