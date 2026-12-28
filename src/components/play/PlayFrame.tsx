"use client";

import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { SideBar } from "@/components/parts/NavBars";
import { HOME, YOU, YOUR_GAMES } from "./paths";
import { StartLayer } from "./StartLayer";

/** Around every screen of the rebuild: + Start over it, and on a wide one the side bar beside it. */
export function PlayFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="flex bg-page">
      <SideBar on={path === HOME ? "home" : path === YOU || path === YOUR_GAMES ? "you" : undefined} />
      <div className="min-w-0 flex-1"><Suspense>{children}</Suspense></div>
      <StartLayer />
    </div>
  );
}
