"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonLook } from "@/components/parts/Button";
import { LogoBlank } from "@/components/parts/LogoBlank";
import { useFreeSheet } from "@/hooks/useFreeSheet";
import { showOverlay, useOverlay } from "@/hooks/useOverlay";
import { FIRST_OPEN_WORD } from "@/lib/vocabulary";
import { FreeNames } from "./FreeNames";
import { FREE_NAMES, LOGIN, SHEET } from "./paths";

const legal = <><Link href="/privacy">{FIRST_OPEN_WORD.privacy}</Link><Link href="/terms">{FIRST_OPEN_WORD.terms}</Link></>;

/** `/`, signed out. */
export function FirstOpen() {
  const sheet = useFreeSheet();
  const router = useRouter();
  const { open } = useOverlay();
  return (
    <main className="flex min-h-dvh flex-col bg-band px-6 pt-[env(safe-area-inset-top)] pb-[max(24px,env(safe-area-inset-bottom))] text-band-text lg:items-center">
      <div className="flex flex-1 flex-col lg:w-[480px] lg:justify-center lg:gap-[26px]">
        <div className="flex flex-1 flex-col justify-center gap-5 lg:flex-none lg:gap-[26px]">
          <h1 className="flex flex-col">
            {/* art: the logo's own lettering */}
            <span className="type-display whitespace-nowrap text-[42px] lg:text-[58px]">{FIRST_OPEN_WORD.lead}</span>
            <LogoBlank size="open" words={FIRST_OPEN_WORD.blank} />
          </h1>
          <p className="type-body text-band-quiet">{FIRST_OPEN_WORD.tagline}</p>
        </div>
        <div className="flex flex-col gap-2.5 lg:flex-row lg:gap-3">
          <Button size="full" className="lg:flex-1" onClick={() => (sheet ? router.push(SHEET) : showOverlay(FREE_NAMES))}>{sheet ? FIRST_OPEN_WORD.keepScoring : FIRST_OPEN_WORD.keepScore}</Button>
          <Link href={LOGIN} className={`${buttonLook("band", "full")} lg:flex-1`}>{FIRST_OPEN_WORD.signIn}</Link>
        </div>
      </div>
      <nav className="flex justify-center gap-5 pt-[18px] type-meta text-band-quiet">{legal}</nav>
      {open === FREE_NAMES && <FreeNames onStarted={() => router.push(SHEET)} />}
    </main>
  );
}
