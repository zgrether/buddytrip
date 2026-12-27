import type { ReactNode } from "react";
import { BottomBar, type Tab } from "@/components/parts/NavBars";
import { Wordmark } from "@/components/parts/Wordmark";

/** A screen behind one of the tabs. */
export function TabScreen({ tab, children }: { tab: Tab; children: ReactNode }) {
  return (
    <div className="flex h-dvh flex-col bg-page text-ink">
      <header className="shrink-0 bg-band pt-[env(safe-area-inset-top)] xl:hidden">
        <div className="flex h-[62px] items-center px-[18px]"><Wordmark /></div>
      </header>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 pb-12 xl:px-9 xl:pt-7">{children}</main>
      <BottomBar on={tab} />
    </div>
  );
}
