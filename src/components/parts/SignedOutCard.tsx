"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { openOverlay } from "@/hooks/useOverlay";
import { useAuthUser } from "@/lib/auth-context";
import { isUnauthorizedError } from "@/lib/authExpiry";
import { problemWords } from "@/lib/mutationErrors";
import { addSlot, hasCard, signInAgain, watchSignedOut } from "@/lib/signedOut";
import { SIGNED_OUT_WORD } from "@/lib/vocabulary";
import { Button } from "./Button";

/** `ds.signed_out_card`: a session that ended while they were in the middle of something. */
export function SignedOutCard({ onSignIn }: { onSignIn: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    card.current?.scrollIntoView({ block: "nearest" });
    // It pushed the page up: what they are typing in stays in view.
    const at = document.activeElement;
    if (at?.matches("input, textarea")) at.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <div ref={card} role="alert" className="flex w-full shrink-0 items-center gap-3 rounded-[14px] border-[1.5px] border-waiting-line bg-waiting-wash px-3.5 py-3 text-waiting-text">
      <p className="min-w-0 flex-1 type-body-strong">{SIGNED_OUT_WORD.says}</p>
      <Button size="medium" className="shrink-0" onClick={onSignIn}>{SIGNED_OUT_WORD.signIn}</Button>
    </div>
  );
}

/** How many sheets are open under this one. */
const Depth = createContext(0);
export function OverSheet({ children }: { children: ReactNode }) {
  return <Depth value={useContext(Depth) + 1}>{children}</Depth>;
}

/**
 * Where the card goes, once the session has ended: right above a screen's or a sheet's main button. Of all there are,
 * the top sheet's has it, and in that the nearest: 0 is the bottom of a page, 1 its main button, 2 a question's own.
 */
export function SignedOutSlot({ near = 1, className }: { near?: -1 | 0 | 1 | 2; className?: string }) {
  const id = useId();
  const level = useContext(Depth) * 10 + near;
  const user = useAuthUser();
  useLayoutEffect(() => addSlot(id, level), [id, level]);
  const mine = useSyncExternalStore(watchSignedOut, () => hasCard(id), () => false);
  if (!mine) return null;
  const card = <SignedOutCard onSignIn={() => signInAgain(user?.id, openOverlay())} />;
  return className ? <div className={className}>{card}</div> : card;
}

/** What a question or an offer says when its button didn't work. `unreached`: what it couldn't do, when it isn't a save. */
export const problemOf = (error: { message: string } | null | undefined, unreached?: string): ReactNode =>
  error && (isUnauthorizedError(error) ? <SignedOutSlot near={2} /> : problemWords(error, unreached));

/** The same on a sheet. Signed out, the sheet's own card says so above the button. */
export const Problem = ({ error, unreached, className = "" }: { error: { message: string } | null; unreached?: string; className?: string }) =>
  error && !isUnauthorizedError(error) && <p role="alert" className={`type-sub text-danger-text ${className}`}>{problemWords(error, unreached)}</p>;
