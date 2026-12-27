"use client";

import { usePathname, useSearchParams } from "next/navigation";

const PARAM = "open";

/**
 * Which sheet is open over a screen, kept in the address: the phone's back button closes it, and a refresh keeps it
 * open. `show` with another one open takes its place.
 */
export function useOverlay() {
  const params = useSearchParams();
  const path = usePathname();
  const open = params.get(PARAM);
  const to = (name: string | null) => {
    const next = new URLSearchParams(params);
    if (name) next.set(PARAM, name);
    else next.delete(PARAM);
    return `${path}${next.size ? `?${next}` : ""}`;
  };
  return {
    open,
    show: (name: string) => {
      if (open) window.history.replaceState({ ours: window.history.state?.ours }, "", to(name));
      else window.history.pushState({ ours: true }, "", to(name));
    },
    close: () => {
      // Opened from here: go back, so back doesn't open it again. Come to straight, by a refresh in a new tab: just drop it.
      if (window.history.state?.ours) window.history.back();
      else window.history.replaceState(null, "", to(null));
    },
  };
}
