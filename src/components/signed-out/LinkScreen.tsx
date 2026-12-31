import type { ReactNode } from "react";
import { LogoBlank } from "@/components/parts/LogoBlank";
import { FIRST_OPEN_WORD } from "@/lib/vocabulary";

/** What a link in an email opens, as drawn on p3-Stop: the logo over the page, with `blank` written in it. */
export function LinkScreen({ blank = "", children }: { blank?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-page text-ink">
      <header className="flex flex-col items-center gap-1 bg-band px-6 pt-[calc(34px+env(safe-area-inset-top))] pb-[29px]">
        <span className="type-display whitespace-nowrap text-paper">{FIRST_OPEN_WORD.lead}</span>
        <LogoBlank size="band" words={blank} />
      </header>
      <main className="mx-auto flex w-full flex-1 flex-col gap-4 px-4 pt-[22px] pb-[max(28px,env(safe-area-inset-bottom))] lg:max-w-[420px] lg:flex-none lg:pt-[38px]">{children}</main>
    </div>
  );
}
