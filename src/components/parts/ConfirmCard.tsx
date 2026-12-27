"use client";

import { useEffect, useRef } from "react";
import { GEAR_WORD } from "@/lib/vocabulary";

const BUTTON = "min-h-11 cursor-pointer rounded-[10px] px-4 type-button";

/** `ds.confirm_card`: asks before something is gone, right where it was tapped. */
export function ConfirmCard({ question, line, action, busy = false, onConfirm, onCancel }: { question: string; line?: string; action: string; busy?: boolean; onConfirm: () => void; onCancel: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    card.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  return (
    <div ref={card} role="group" aria-label={question} className="flex shrink-0 scroll-m-3 flex-col gap-2.5 rounded-[14px] border-[1.5px] border-danger-line/33 bg-danger-wash p-3.5">
      <p className="type-row-title">{question}</p>
      {line && <p className="type-body text-quiet">{line}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={`${BUTTON} border-[1.5px] border-line bg-card`}>{GEAR_WORD.cancel}</button>
        <button type="button" onClick={onConfirm} disabled={busy} className={`${BUTTON} bg-danger-line text-card disabled:opacity-60`}>{action}</button>
      </div>
    </div>
  );
}
