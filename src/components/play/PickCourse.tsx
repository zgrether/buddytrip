"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CoursePicker } from "@/components/games/course/CoursePicker";
import { OverSheet, SignedOutSlot } from "@/components/parts/SignedOutCard";
import { withCourse, withoutCourse, type GolfDraft } from "@/lib/golfDraft";
import { trpc } from "@/lib/trpc-client";
import { COURSE_WORD } from "@/lib/vocabulary";

/** v1's course picker, over a screen until Phase 4 builds the course library. A dialog of its own, so Escape closes it and not what's under it. */
export function PickCourse({ draft, onChange, onDone }: { draft: GolfDraft; onChange: (next: GolfDraft) => void; onDone: () => void }) {
  const utils = trpc.useUtils();
  const [wrong, setWrong] = useState<string | null>(null);
  const leave = useRef(onDone);
  useEffect(() => {
    leave.current = onDone;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && leave.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const apply = async (picked: { id: string; name: string; teeName?: string }) => {
    try {
      const next = withCourse(draft, picked, await utils.courses.getById.fetch({ courseId: picked.id }));
      if (!next) return setWrong(COURSE_WORD.badIndex);
      onChange(next);
      onDone();
    } catch {
      setWrong(COURSE_WORD.failed);
    }
  };
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={COURSE_WORD.pick}>
      <CoursePicker
        onApply={(picked) => void apply(picked)}
        onClose={onDone}
        onNone={draft.course ? () => {
          onChange(withoutCourse(draft));
          onDone();
        } : undefined}
      />
      <OverSheet><SignedOutSlot className="fixed inset-x-4 bottom-6 z-50 mx-auto max-w-[480px]" /></OverSheet>
      {wrong && (
        <p role="alert" className="fixed inset-x-4 bottom-6 z-50 mx-auto max-w-[480px] rounded-xl border-[1.5px] border-danger-line bg-danger-wash px-3.5 py-3 type-body-strong text-danger-text">{wrong}</p>
      )}
    </div>,
    document.body,
  );
}
