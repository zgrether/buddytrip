"use client";

import { ChevronLeft, Mail, Settings, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { goUp } from "@/hooks/goUp";
import type { CrewMark } from "@/lib/storedNames";
import { CREW_SETTINGS_WORD, CREWS_WORD } from "@/lib/vocabulary";
import { Avatar } from "./Avatar";
import { CrewDot, CrewStrip, crewVar, type CrewLook } from "./CrewDot";
import type { PickableFace } from "./PersonFace";
import { WaitingPill } from "./WaitingPill";

/** The crew's color on white: its header's ground, and the ring around each face on it. */
const tint = (color: CrewLook) => `color-mix(in srgb, ${crewVar(color)} 32%, var(--color-card))`;

interface Crew { name: string; color: CrewLook; mark: CrewMark }

/**
 * On a phone the row is 54px tall with 6px above it on every page of a crew, so the arrow and the dot stay where they are
 * from one to the next (Zach, 30 Dec). What is below it is `look`'s. A computer's is redrawn in P4-06.
 */
function Band({ crew, back, phoneBack = false, look, style, children, foot }: { crew: Crew; back: string; /** A wide screen has the side bar instead. */ phoneBack?: boolean; look: string; style?: CSSProperties; children: ReactNode; foot?: ReactNode }) {
  const router = useRouter();
  return (
    <header className="shrink-0 pt-[env(safe-area-inset-top)] text-ink" style={{ backgroundColor: tint(crew.color), ...style }}>
      <CrewStrip color={crew.color} />
      <div className={`flex items-center gap-2.5 px-3 pt-1.5 max-xl:box-content max-xl:min-h-[54px] xl:gap-4 xl:px-10 ${look}`}>
        <Link replace href={back} onNavigate={(e) => { e.preventDefault(); goUp(router, back); }} aria-label="Back" className={`-ml-1.5 flex h-11 w-9 shrink-0 items-center justify-center ${phoneBack ? "xl:hidden" : ""}`}>
          <ChevronLeft aria-hidden="true" size={22} strokeWidth={2.4} />
        </Link>
        <CrewDot color={crew.color} mark={crew.mark} size={40} />
        {children}
      </div>
      {foot}
    </header>
  );
}

/**
 * `ds.crew_header`: the top of a crew's page, in its own color, or in gray once it's archived. The faces, with
 * the people icon and how many people wait for my yes beside them, open Members. `settings`: where the gear goes, for whoever has one. On a phone the name's 24px line,
 * 2px and the 28px faces fill the row, and the tabs are 8px below it.
 */
export function CrewHeader({ crew, people, members, back, settings, onLeave, tabs }: { crew: Crew; people: { count: number; waiting: number; faces: PickableFace[] }; members: string; back: string; settings?: string; /** On to one of its other pages. */ onLeave: () => void; tabs: ReactNode }) {
  /** Five faces, the rest and the number only fit on the narrowest phones with the faces closer together. */
  const lap = people.waiting && people.faces.length > 4 ? "-ml-1.5 max-[359px]:-ml-3.5" : "-ml-1.5";
  const ring = { boxShadow: `0 0 0 2px ${tint(crew.color)}` };
  return (
    <Band crew={crew} back={back} phoneBack={crew.color !== "ended"} look="pb-2 xl:py-[22px]" foot={tabs}>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 xl:flex-row xl:items-center xl:gap-6">
        <h1 className="truncate type-title max-xl:h-6 max-xl:content-center xl:flex-1">{crew.name}</h1>
        <Link href={members} onClick={onLeave} aria-label={CREWS_WORD.openPeople(people.count, people.waiting)} className="relative flex items-center self-start before:absolute before:-inset-x-1 before:-inset-y-2 xl:self-auto">
          {people.faces.map((f, i) => (
            <span key={f.id} className={`relative flex rounded-full ${i ? lap : ""}`} style={ring}>
              <Avatar name={f.name} mark={f.mark} photo={f.photo} />
              {f.pending && (
                <span className="absolute -right-0.5 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full border-2 border-card bg-waiting-line text-card"><Mail size={7} strokeWidth={3} /></span>
              )}
            </span>
          ))}
          {people.count > people.faces.length && (
            <span className="-ml-1.5 flex h-7 min-w-7 items-center justify-center rounded-full bg-card px-1 type-meta" style={ring}>+{people.count - people.faces.length}</span>
          )}
          <Users aria-hidden="true" size={20} className="mr-1.5 ml-2 shrink-0" />
          <WaitingPill said count={people.waiting} />
        </Link>
      </div>
      {settings && (
        <Link href={settings} onClick={onLeave} aria-label={CREW_SETTINGS_WORD.gear} className="-mr-1.5 flex size-11 shrink-0 items-center justify-center"><Settings aria-hidden="true" size={20} /></Link>
      )}
    </Band>
  );
}

/**
 * `ds.crew_header` with `page`: a page inside the crew, its name tight under the crew's and 2px in from it on a phone, so
 * the crew's name is the leftmost text. The two are centered on the dot, which puts the name lower than on the crew's page.
 */
export function CrewPageHeader({ crew, page, back }: { crew: Crew; page: string; back: string }) {
  return (
    <Band crew={crew} back={back} look="pb-1.5 xl:py-3.5" style={{ borderBottom: `1px solid color-mix(in srgb, ${crewVar(crew.color)} 55%, transparent)` }}>
      <h1 className="flex min-w-0 flex-1 flex-col">
        <span className="truncate type-title">{crew.name}</span>
        <span className="type-subtitle max-xl:ml-0.5" style={{ color: `color-mix(in srgb, var(--color-ink) 72%, ${crewVar(crew.color)})` }}>{page}</span>
      </h1>
    </Band>
  );
}
