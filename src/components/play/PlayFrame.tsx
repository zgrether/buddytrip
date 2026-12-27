"use client";

import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { SideBar } from "@/components/parts/NavBars";
import { HOME, YOU } from "./paths";

/** Around every screen of the rebuild: on a wide one, the side bar. */
export function PlayFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="flex bg-page">
      <SideBar on={path === HOME ? "home" : path === YOU ? "you" : undefined} />
      <div className="min-w-0 flex-1"><Suspense>{children}</Suspense></div>
    </div>
  );
}
