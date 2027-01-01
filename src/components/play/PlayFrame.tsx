"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, type ReactNode } from "react";
import { SideBar } from "@/components/parts/NavBars";
import { landed } from "@/hooks/goUp";
import { useLiveCrews } from "@/hooks/useLive";
import { useAuthUser } from "@/lib/auth-context";
import { leaveArriving, routerIs, useArriving } from "./arriving";
import { GameFrame } from "./GameFrame";
import { CREWS, HOME, INVITE, YOU, YOUR_GAMES } from "./paths";
import { StartLayer } from "./StartLayer";

/** Around every screen of the rebuild: + Start over it, on a wide one the side bar beside it, and a game being opened in its place. */
export function PlayFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const arriving = useArriving();
  const user = useAuthUser();
  // Not on You and Your games, which are right when they're opened.
  useLiveCrews(path === YOU || path === YOUR_GAMES ? null : user?.id);
  useEffect(() => routerIs(router), [router]);
  useEffect(() => {
    leaveArriving(path);
    landed(path);
  }, [path]);
  return (
    <div className="flex bg-page">
      <SideBar on={path === HOME ? "home" : path === YOU || path === YOUR_GAMES ? "you" : path === CREWS || path === INVITE || path.startsWith(`${CREWS}/`) ? "crews" : undefined} />
      <div className="min-w-0 flex-1">
        {arriving && <GameFrame key={arriving.id} gameId={arriving.id} known={arriving} onBack={() => leaveArriving()} />}
        <div className={arriving ? "hidden" : undefined}><Suspense>{children}</Suspense></div>
      </div>
      <StartLayer />
    </div>
  );
}
