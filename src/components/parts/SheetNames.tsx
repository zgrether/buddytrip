"use client";

import { Fragment, useLayoutEffect, useRef, type ReactNode } from "react";

/** As drawn, and as narrow and small as names go: Archivo's width in percent, and pixels (Zach, 27 Dec). */
const WIDTH = { most: 100, least: 75 };
const SIZE = { most: 16, least: 12 };
const STEPS = 8;

const widthOf = (el: HTMLElement) => {
  const text = document.createRange();
  text.selectNodeContents(el);
  return text.getBoundingClientRect().width;
};

/**
 * The names across the top of a score sheet (`ds.fit_names`), in a grid whose first column is the rounds. Every name
 * has one look: they narrow and shrink together until the longest fits. If it still doesn't, names wrap at a space,
 * and an ellipsis is the last resort.
 */
export function SheetNames({ names, chosen, cell }: {
  names: { id: string; name: string }[];
  chosen?: string;
  /** What holds each name, where it isn't a table's heading. */
  cell?: (id: string, label: ReactNode) => ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const all = names.map((n) => n.name).join("\n");
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const fit = () => {
      const labels = [...el.querySelectorAll<HTMLElement>("[data-name]")];
      const look = (step: number, wrap: boolean) => {
        const at = (range: typeof WIDTH) => range.most - ((range.most - range.least) * step) / STEPS;
        el.style.setProperty("--name-width", `${at(WIDTH)}%`);
        el.style.setProperty("--name-size", `${at(SIZE)}px`);
        el.style.setProperty("--name-wrap", wrap ? "normal" : "nowrap");
      };
      for (let step = 0; step <= STEPS; step++) {
        look(step, false);
        if (labels.every((l) => widthOf(l) <= l.clientWidth)) return;
      }
      look(STEPS, true);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    // Measured again once the real font is in.
    void document.fonts?.ready.then(fit);
    return () => watch.disconnect();
  }, [all]);
  return (
    <div ref={row} className="col-span-full col-start-2 grid grid-cols-subgrid">
      {names.map((n) => {
        const label = (
          // art: sized to its column
          <span data-name className="max-h-[2lh] w-full overflow-hidden text-center text-ellipsis type-row-title" style={{ fontSize: "var(--name-size)", fontStretch: "var(--name-width)", whiteSpace: "var(--name-wrap)" as "normal" }}>
            {/* A name breaks at its spaces only, never at a hyphen. */}
            {n.name.split(" ").map((word, i) => <Fragment key={i}>{i > 0 && " "}<span className="whitespace-nowrap">{word}</span></Fragment>)}
          </span>
        );
        return cell ? cell(n.id, label) : (
          <span key={n.id} role="columnheader" className="relative flex min-w-0 items-center justify-center px-0.5">
            {label}
            {n.id === chosen && <span aria-hidden="true" className="absolute inset-x-0.5 bottom-0 mx-auto h-1 max-w-[76px] bg-pen-text" />}
          </span>
        );
      })}
    </div>
  );
}
