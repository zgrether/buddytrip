import { Caveat_Brush } from "next/font/google";

/** The logo's handwriting, and nothing else's (TYPOGRAPHY.md section 1). */
const written = Caveat_Brush({ subsets: ["latin"], weight: "400", display: "swap" });

/** The blank in "Put me down for ____", filled in. */
export function WrittenAnswer({ children }: { children: string }) {
  return (
    <span className="relative inline-flex h-[46px] min-w-[150px] items-end self-start pr-1.5 pb-2 text-band-pen">
      {/* art: the logo's own lettering */}
      <span className={`whitespace-nowrap ${written.className}`} style={{ fontSize: 38, lineHeight: 1 }}>{children}</span>
      <svg aria-hidden="true" viewBox="0 0 100 8" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-2 w-full">
        <path d="M2 5.2 C 18 3.4, 30 6.4, 48 4.6 S 80 3.2, 98 4.8" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </span>
  );
}
