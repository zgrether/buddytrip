"use client";

import { House, Plus, User, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useWaitingInvites } from "@/hooks/useWaitingInvites";
import { INVITED_WORD, TAB_WORD } from "@/lib/vocabulary";
import { openStart } from "../play/lastCrew";
import { CREWS, HOME, YOU } from "../play/paths";
import { Wordmark } from "./Wordmark";

/** The tabs that work so far. Events joins them with its screens (D52). */
export type Tab = "home" | "crews" | "you";
interface Item { tab: Tab; href: string; icon: LucideIcon }
const HOME_TAB: Item = { tab: "home", href: HOME, icon: House };
const CREWS_TAB: Item = { tab: "crews", href: CREWS, icon: Users };
const YOU_TAB: Item = { tab: "you", href: YOU, icon: User };

/** An invite is waiting on Crews. */
const Dot = ({ side = false }: { side?: boolean }) => (
  <span role="img" aria-label={INVITED_WORD.dot} className={`size-[9px] rounded-full bg-band-pen ${side ? "ml-auto" : "absolute -top-[3px] -right-[5px]"}`} />
);

/** `ds.bottom_bar`: the phone's tabs around the +, with the page fading out above them. `starts`: a game can be started from this page. */
export function BottomBar({ on, starts = true }: { on: Tab; starts?: boolean }) {
  const invited = !!useWaitingInvites().data?.length;
  const tab = ({ tab, href, icon: Icon }: Item) => (
    <Link replace href={href} aria-current={on === tab ? "page" : undefined} className={`flex min-h-14 flex-col items-center justify-center gap-[3px] ${on === tab ? "text-band-pen" : "text-band-quiet"}`}>
      <span className="relative inline-flex"><Icon aria-hidden="true" size={22} />{tab === "crews" && invited && <Dot />}</span>
      <span className="type-meta">{TAB_WORD[tab]}</span>
    </Link>
  );
  return (
    <nav aria-label={TAB_WORD.label} className="relative grid shrink-0 grid-cols-4 items-center border-t border-band-line bg-band pt-2 pb-[max(10px,env(safe-area-inset-bottom))] xl:hidden">
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-[45px] h-11 bg-linear-to-t from-page to-transparent" />
      {tab(HOME_TAB)}
      {tab(CREWS_TAB)}
      {starts ? (
        <button type="button" onClick={openStart} aria-haspopup="dialog" aria-label={TAB_WORD.start} className="flex size-[54px] cursor-pointer items-center justify-center justify-self-center rounded-full bg-pen text-on-pen"><Plus aria-hidden="true" size={28} strokeWidth={1.8} /></button>
      ) : <span className="h-[54px]" />}
      {tab(YOU_TAB)}
    </nav>
  );
}

/** `ds.side_bar`: a wide screen's tabs, beside every page. */
export function SideBar({ on }: { on?: Tab }) {
  const invited = !!useWaitingInvites().data?.length;
  return (
    <nav aria-label={TAB_WORD.label} className="sticky top-0 hidden h-dvh w-[260px] shrink-0 flex-col gap-1.5 border-r border-band-line bg-band px-3.5 pt-[22px] pb-[18px] text-band-text xl:flex">
      <span className="px-2.5 pb-3.5"><Wordmark size={30} /></span>
      <button type="button" onClick={openStart} aria-haspopup="dialog" className="mb-2.5 flex cursor-pointer min-h-[46px] items-center justify-center gap-2 rounded-full bg-pen type-body-strong text-on-pen">+ {TAB_WORD.new}</button>
      {[HOME_TAB, CREWS_TAB, YOU_TAB].map(({ tab, href, icon: Icon }) => (
        <Link key={tab} href={href} aria-current={on === tab ? "page" : undefined} className={`flex min-h-10 items-center gap-3 rounded-[10px] px-3 type-body ${on === tab ? "text-band-pen" : ""}`}>
          <Icon aria-hidden="true" size={19} />
          {TAB_WORD[tab]}
          {tab === "crews" && invited && <Dot side />}
        </Link>
      ))}
    </nav>
  );
}
