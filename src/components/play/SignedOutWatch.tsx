"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { SignedOutSlot } from "@/components/parts/SignedOutCard";
import { openAgain } from "@/hooks/useOverlay";
import { useAuthLoaded, useAuthUser } from "@/lib/auth-context";
import { bringBack, isSignedOut } from "@/lib/signedOut";
import { dropOthersDrafts } from "./startDrafts";

/** For every page, when a session ends while someone is in the middle of something (#1868): what they typed comes back with them. */
export function SignedOutWatch() {
  const path = usePathname();
  const account = useAuthUser()?.id ?? null;
  const loaded = useAuthLoaded();
  const at = useRef(path);
  useEffect(() => {
    if (at.current === path) return;
    at.current = path;
    // They left the page the card was on. The next one is loaded as for anyone who isn't signed in.
    if (isSignedOut()) window.location.reload();
  }, [path]);
  useEffect(() => {
    if (!loaded) return;
    if (account) dropOthersDrafts(account);
    bringBack(account, openAgain);
  }, [path, account, loaded]);
  // v1's screens have no place of their own for it.
  return <SignedOutSlot near={-1} className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-50 mx-auto max-w-[480px]" />;
}
