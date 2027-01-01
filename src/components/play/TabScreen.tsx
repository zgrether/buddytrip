import type { ReactNode, Ref } from "react";
import { BottomBar, type Tab } from "@/components/parts/NavBars";
import { SignedOutSlot } from "@/components/parts/SignedOutCard";
import { Wordmark } from "@/components/parts/Wordmark";

/** A screen behind one of the tabs. `band` is a page further in: its own, in place of the wordmark. */
export function TabScreen({ tab, band, ref, children }: { tab: Tab; band?: ReactNode; /** What scrolls. */ ref?: Ref<HTMLElement>; children: ReactNode }) {
  return (
    <div className="flex h-dvh flex-col bg-page text-ink">
      {band ?? (
        <header className="shrink-0 bg-band pt-[env(safe-area-inset-top)] xl:hidden">
          <div className="flex h-[62px] items-center px-[18px]"><Wordmark /></div>
        </header>
      )}
      <main ref={ref} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 pb-12 xl:px-9 xl:pt-7">{children}</main>
      <SignedOutSlot near={0} className="mx-auto w-full max-w-[560px] shrink-0 px-3 py-2" />
      <BottomBar on={tab} />
    </div>
  );
}
