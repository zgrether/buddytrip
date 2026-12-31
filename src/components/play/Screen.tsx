import type { ReactNode } from "react";
import { HeaderBand } from "@/components/parts/HeaderBand";
import { SignedOutSlot } from "@/components/parts/SignedOutCard";
import { HOME } from "./paths";

/** A game's screens: the band, and what's beneath it. */
export function Screen({ children, back = HOME, ...band }: Omit<Parameters<typeof HeaderBand>[0], "back"> & { back?: string; children?: ReactNode }) {
  return (
    <div className="flex h-dvh flex-col bg-page text-ink">
      <HeaderBand back={back} {...band} />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
      <SignedOutSlot near={0} className="mx-auto w-full max-w-[560px] shrink-0 px-3 pt-2 pb-[max(12px,env(safe-area-inset-bottom))]" />
    </div>
  );
}
