"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { GEAR_WORD } from "@/lib/vocabulary";

const BUTTON = "min-h-11 cursor-pointer rounded-[10px] px-4 type-button";

/** `ds.confirm_card`: asks before something is gone, right where it was tapped. `keep`: the way out, when Cancel would be read two ways. */
export function ConfirmCard({ question, line, action, keep = GEAR_WORD.cancel, tone = "danger", settle = tone === "neutral", problem, busy = false, onConfirm, onCancel }: { question: string; line?: string; action: string; keep?: string; /** Nothing is being warned about: someone who leaves a crew doesn't want to be in it any more. */ tone?: "danger" | "neutral"; /** The button puts something right, and takes nothing away. */ settle?: boolean; /** It was tried, and didn't happen. */ problem?: ReactNode; busy?: boolean; onConfirm: () => void; onCancel: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    card.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  return (
    <div ref={card} role="group" aria-label={question} className={`flex shrink-0 scroll-m-3 flex-col gap-2.5 rounded-[14px] border-[1.5px] p-3.5 ${tone === "neutral" ? "border-line bg-card" : "border-danger-line/33 bg-danger-wash"}`}>
      <p className="type-row-title">{question}</p>
      {line && <p className="type-body text-quiet">{line}</p>}
      {typeof problem === "string" ? <p role="alert" className="type-sub text-danger-text">{problem}</p> : problem}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={busy} className={`${BUTTON} border-[1.5px] border-line bg-card disabled:opacity-60`}>{keep}</button>
        <button type="button" onClick={onConfirm} disabled={busy} className={`${BUTTON} ${settle ? "bg-pen text-on-pen" : "bg-danger-line text-card"} disabled:opacity-60`}>{action}</button>
      </div>
    </div>
  );
}
