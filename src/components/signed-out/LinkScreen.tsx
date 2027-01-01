import type { ReactNode } from "react";
import { CrewDot, CrewStrip } from "@/components/parts/CrewDot";
import { LogoBlank } from "@/components/parts/LogoBlank";
import { BottomBar } from "@/components/parts/NavBars";
import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { FIRST_OPEN_WORD, INVITE_PAGE_WORD } from "@/lib/vocabulary";

export interface LinkCrew {
  name: string;
  color: CrewColor;
  mark: CrewMark;
}

/**
 * What a link in an email opens, as drawn on p3-Stop and p3-InviteJoin: the logo over the page, with the crew it's for
 * written in it. `tabs`: they're signed in, so the tabs are there and the crew's dot is over the logo. Signed out, only a wide screen
 * has room for the dot, but for a page with no form on it: `dot`.
 */
export function LinkScreen({ crew, tabs = false, dot = tabs, children }: { crew?: LinkCrew; tabs?: boolean; dot?: boolean; children: ReactNode }) {
  return (
    <div className={`flex flex-col bg-page text-ink ${tabs ? "h-dvh" : "min-h-dvh"}`}>
      <header className="shrink-0 bg-band">
        <div className={`flex flex-col items-center gap-1 px-6 text-center ${dot ? "pt-[calc(40px+env(safe-area-inset-top))] pb-8" : `pt-[calc(34px+env(safe-area-inset-top))] ${crew ? "pb-6 lg:pt-10 lg:pb-8" : "pb-[29px]"}`}`}>
          {crew && <span className={`mb-3.5 ${dot ? "flex" : "hidden lg:flex"}`}><CrewDot color={crew.color} mark={crew.mark} size={72} /></span>}
          <span className="type-display whitespace-nowrap text-paper">{FIRST_OPEN_WORD.lead}</span>
          <LogoBlank size="band" words={crew ? INVITE_PAGE_WORD.joining(crew.name) : ""} />
        </div>
        {crew && <CrewStrip color={crew.color} />}
      </header>
      <main className={`mx-auto flex w-full flex-1 flex-col gap-4 px-4 pt-[22px] lg:max-w-[420px] lg:pt-[38px] ${tabs ? "min-h-0 overflow-y-auto pb-[52px]" : "pb-[max(28px,env(safe-area-inset-bottom))] lg:flex-none"}`}>{children}</main>
      {tabs && <BottomBar on="crews" />}
    </div>
  );
}

/** What a link that has nothing to ask says. */
export const Says = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="flex flex-col gap-1">
    <h1 className="type-headline">{title}</h1>
    <p className="type-body text-quiet">{children}</p>
  </div>
);

/** The bottom of a phone, and right under the words on a wide screen. */
export const AtTheEnd = ({ children }: { children: ReactNode }) => <div className="mt-auto flex flex-col gap-3 lg:mt-0">{children}</div>;
