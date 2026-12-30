"use client";

import { ChevronLeft, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { goUp } from "@/hooks/goUp";
import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { CREWS_WORD } from "@/lib/vocabulary";
import { Avatar } from "./Avatar";
import { CrewDot, CrewStrip } from "./CrewDot";
import type { PickableFace } from "./PersonFace";

/** The crew's color on white: its header's ground, and the ring around each face on it. */
const tint = (color: CrewColor) => `color-mix(in srgb, var(--color-crew-${color}) 32%, var(--color-card))`;

/** `ds.crew_header`: the top of a crew's page, in its own color. The faces open nothing until Members is there (P3-04). */
export function CrewHeader({ crew, people, back, tabs }: { crew: { name: string; color: CrewColor; mark: CrewMark }; people: { count: number; faces: PickableFace[] }; back: string; tabs: ReactNode }) {
  const router = useRouter();
  const ring = { boxShadow: `0 0 0 2px ${tint(crew.color)}` };
  return (
    <header className="shrink-0 pt-[env(safe-area-inset-top)] text-ink" style={{ backgroundColor: tint(crew.color) }}>
      <CrewStrip color={crew.color} />
      <div className="flex items-center gap-2.5 px-3 pt-1.5 pb-2.5 xl:gap-4 xl:px-10 xl:py-[22px]">
        <Link replace href={back} onNavigate={(e) => { e.preventDefault(); goUp(router, back); }} aria-label="Back" className="-ml-1.5 flex h-11 w-9 shrink-0 items-center justify-center xl:hidden">
          <ChevronLeft aria-hidden="true" size={22} strokeWidth={2.4} />
        </Link>
        <CrewDot color={crew.color} mark={crew.mark} size={40} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 xl:flex-row xl:items-center xl:gap-6">
          <h1 className="truncate type-title xl:flex-1">{crew.name}</h1>
          <div role="img" aria-label={CREWS_WORD.people(people.count)} className="flex items-center">
            {people.faces.map((f, i) => (
              <span key={f.id} className={`relative flex rounded-full ${i ? "-ml-1.5" : ""}`} style={ring}>
                <Avatar name={f.name} mark={f.mark} photo={f.photo} />
                {f.pending && (
                  <span className="absolute -right-0.5 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full border-2 border-card bg-waiting-line text-card"><Mail size={7} strokeWidth={3} /></span>
                )}
              </span>
            ))}
            {people.count > people.faces.length && (
              <span className="-ml-1.5 flex h-7 min-w-7 items-center justify-center rounded-full bg-card px-1 type-meta" style={ring}>+{people.count - people.faces.length}</span>
            )}
          </div>
        </div>
      </div>
      {tabs}
    </header>
  );
}
