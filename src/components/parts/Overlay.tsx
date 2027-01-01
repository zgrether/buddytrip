"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ScrollLock } from "@/hooks/useScrollLock";
import type { CrewColor } from "@/lib/storedNames";
import { SHEET_WORD } from "@/lib/vocabulary";
import { Button } from "./Button";
import { OverSheet, SignedOutSlot } from "./SignedOutCard";

const FIELDS = "button:not(:disabled), input, textarea, [href], [tabindex='0']";

/** What a sheet and a dialog share: the dimmed page behind, the way out, and the keyboard kept inside. */
function Overlay({ label, onClose, stays = false, className, children }: {
  label: string;
  onClose: () => void;
  /** A click outside does nothing: for one that holds work a stray click shouldn't put away. */
  stays?: boolean;
  className: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!panel.current?.contains(before)) panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // Only the one on top answers, and not to a key a field in it has used.
      if (e.defaultPrevented) return;
      if ([...document.querySelectorAll("[role=dialog]")].at(-1) !== panel.current) return;
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab" || !panel.current) return;
      const all = [...panel.current.querySelectorAll<HTMLElement>(FIELDS)];
      const edge = e.shiftKey ? all[0] : all.at(-1);
      if (document.activeElement !== edge && panel.current.contains(document.activeElement)) return;
      e.preventDefault();
      (e.shiftKey ? all.at(-1) : all[0])?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus({ preventScroll: true });
    };
  }, []);
  const tree = (
    <ScrollLock>
      <div className="fixed inset-0 z-50 flex flex-col text-ink">
        <div className="absolute inset-0 bg-ink/45" onClick={stays ? undefined : onClose} />
        <div ref={panel} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className={`relative m-auto flex flex-col bg-float outline-none ${className}`}>
          <OverSheet>{children}</OverSheet>
        </div>
      </div>
    </ScrollLock>
  );
  return typeof document === "undefined" ? tree : createPortal(tree, document.body);
}

/** A `TextButton` centered under a sheet's Save, in the room its foot has. */
export const UNDER_SAVE = "-mb-3.5 self-center";

/** `ds.sheet`: up from the bottom of a phone, in the middle of a wide screen. `action` stands in for Done; null is no button. `wide` is for a scorecard's eighteen holes. */
export function BottomSheet({ title, head, onClose, stays, action, wide = false, children }: { title: string; /** Drawn in place of the title. */ head?: ReactNode; onClose: () => void; /** Something in it has changed, and isn't saved. */ stays?: boolean; action?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <Overlay label={title} onClose={onClose} stays={stays} className={`max-h-[90dvh] w-full gap-2 overflow-y-auto overscroll-contain rounded-t-[18px] px-4 pt-2 pb-[max(20px,env(safe-area-inset-bottom))] max-lg:mb-0 lg:rounded-[18px] ${wide ? "lg:max-w-[820px]" : "lg:max-w-[420px]"}`}>
      <span aria-hidden="true" className="mb-1.5 h-1 w-9 shrink-0 self-center rounded-sm bg-float-line" />
      {head ?? <h2 className="mb-1 type-sheet-title">{title}</h2>}
      {children}
      <SignedOutSlot />
      {action !== null && <div className="mt-1.5 flex shrink-0 flex-col">{action ?? <Button size="full" onClick={onClose}>{SHEET_WORD.done}</Button>}</div>}
    </Overlay>
  );
}

/** `ds.name_dialog`: a small card that asks for one name. */
export function DialogCard({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Overlay label={title} onClose={onClose} className="max-h-full w-80 max-w-[calc(100%-32px)] gap-3.5 overflow-y-auto overscroll-contain rounded-[20px] p-5 max-lg:mt-[22dvh] max-lg:mb-auto">
      <h2 className="type-row-title">{title}</h2>
      {children}
    </Overlay>
  );
}

/** In the middle of the page on any screen: said once, with one button (p-CrewWelcome). */
export function WelcomeCard({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  return (
    <Overlay label={label} onClose={onClose} className="max-h-[calc(100%-32px)] w-[330px] max-w-[calc(100%-32px)] items-center gap-[18px] overflow-y-auto overscroll-contain rounded-[20px] px-5 pt-6 pb-5 text-center shadow-dialog">
      {children}
    </Overlay>
  );
}

/**
 * `ds.start_layer`: a whole screen of its own over the page, on a phone, and a dialog in the middle of a wide one. The
 * middle scrolls; the band and the buttons stay. A click outside does nothing.
 */
export function LayerPanel({ label, onClose, band, crew, buttons, children }: { label: string; onClose: () => void; band: ReactNode; /** The band is this crew's own color, and not Ink. */ crew?: CrewColor; buttons: ReactNode; children?: ReactNode }) {
  return (
    <Overlay stays label={label} onClose={onClose} className="w-full overflow-hidden max-lg:h-full lg:max-h-[calc(100dvh-48px)] lg:min-h-[min(400px,calc(100dvh-48px))] lg:w-[480px] lg:rounded-[20px] lg:shadow-dialog">
      <header className={`shrink-0 pt-[env(safe-area-inset-top)] ${crew ? "" : "bg-band text-band-text"}`} style={crew && { backgroundColor: `color-mix(in srgb, var(--color-crew-${crew}) 32%, var(--color-card))` }}>{band}</header>
      <div className="flex min-h-0 flex-auto flex-col overflow-y-auto overscroll-contain px-4 pt-[18px] pb-2">{children}</div>
      <SignedOutSlot className="shrink-0 px-4 pt-3" />
      <div className="flex shrink-0 gap-2.5 px-4 pt-3 pb-[max(20px,env(safe-area-inset-bottom))]">{buttons}</div>
    </Overlay>
  );
}
