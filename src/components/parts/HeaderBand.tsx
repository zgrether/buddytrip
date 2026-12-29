"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { goUp } from "@/hooks/goUp";
import type { CrewColor } from "@/lib/storedNames";
import { CrewStrip } from "./CrewDot";

const BACK = "flex h-11 w-10 shrink-0 cursor-pointer items-center justify-center";

/** `ds.header_band`: the Ink band at the top of a screen, with the crew's color along its edge inside a crew. */
export function HeaderBand({ title, back, onBack, crew, right }: { title: string; back?: string; /** Before going back there, or with no `back`, instead of it. */ onBack?: () => void; crew?: CrewColor | null; right?: ReactNode }) {
  const router = useRouter();
  return (
    <header className="shrink-0 bg-band pt-[env(safe-area-inset-top)] text-band-text">
      {crew && <CrewStrip color={crew} />}
      <div className="flex min-h-[62px] items-center gap-1 px-2 py-1.5">
        {back ? (
          <Link replace href={back} onClick={onBack} onNavigate={(e) => { e.preventDefault(); goUp(router, back); }} aria-label="Back" className={BACK}>
            <ChevronLeft aria-hidden="true" size={22} strokeWidth={2.4} />
          </Link>
        ) : onBack ? (
          <button type="button" onClick={onBack} aria-label="Back" className={BACK}>
            <ChevronLeft aria-hidden="true" size={22} strokeWidth={2.4} />
          </button>
        ) : (
          <span className="w-2" />
        )}
        <h1 className="line-clamp-2 min-w-0 flex-1 type-title">{title}</h1>
        {right}
      </div>
    </header>
  );
}
