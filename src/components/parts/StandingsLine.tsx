"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Standing } from "@/lib/home";
import { standingsWords } from "@/lib/vocabulary";


const widthOf = (el: HTMLElement) => el.getBoundingClientRect().width;

/**
 * A live score sheet game's line on Home (`ds.game_row`): "Mom 54 · Dad 30 · Kate 25 · 2 more". As many people as fit
 * the card, whole, and then how many are left. A leader too long for the line on their own has their name cut, never
 * their score.
 */
export function StandingsLine({ standings, of }: {
  /** Best first. */
  standings: Standing[];
  /** Everyone playing, with a score or without. */
  of: number;
}) {
  const line = useRef<HTMLSpanElement>(null);
  const ruler = useRef<HTMLSpanElement>(null);
  /** How many are shown whole. 0: not even the leader. */
  const [shown, show] = useState(standings.length);
  const all = Array.from({ length: standings.length }, (_, i) => standingsWords(standings.slice(0, i + 1), of)).join("\n");
  useLayoutEffect(() => {
    const [el, measure] = [line.current, ruler.current];
    if (!el || !measure) return;
    const lines = all.split("\n");
    const fits = (words: string) => {
      measure.textContent = words;
      return widthOf(measure) <= widthOf(el);
    };
    const fit = () => {
      let count = lines.length;
      while (count > 0 && !fits(lines[count - 1])) count--;
      measure.textContent = "";
      show(count);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    // Measured again once the real font is in.
    void document.fonts?.ready.then(fit);
    return () => watch.disconnect();
  }, [all]);

  const [leader] = standings;
  return (
    <span ref={line} className="relative flex min-w-0 flex-1 overflow-hidden whitespace-pre type-sub text-quiet">
      {shown > 0 ? standingsWords(standings.slice(0, shown), of) : (
        <>
          <span className="truncate">{leader.name}</span>
          <span className="shrink-0">{standingsWords([leader], of).slice(leader.name.length)}</span>
        </>
      )}
      <span ref={ruler} aria-hidden className="invisible absolute left-0 top-0" />
    </span>
  );
}
