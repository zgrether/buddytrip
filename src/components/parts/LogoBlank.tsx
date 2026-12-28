import { Caveat_Brush } from "next/font/google";

/** The logo's handwriting, and nothing else's (TYPOGRAPHY.md section 1). */
const written = Caveat_Brush({ subsets: ["latin"], weight: "400", display: "swap" });

/** `ds.logo_blank`: the blank in "Put me down for ____", with these words in it. `open` is First open's size. */
export function LogoBlank({ words, size = "start" }: { words: string; size?: "start" | "open" }) {
  return (
    // art: the logo's own lettering, and its line is sized by it
    <span className={`relative inline-flex h-[1.21em] min-w-[3.95em] items-end self-start pr-[.16em] pb-[.21em] text-band-pen ${size === "open" ? "text-[50px] lg:text-[68px]" : "text-[38px]"} ${written.className}`} style={{ lineHeight: 1 }}>
      <span className="whitespace-nowrap">{words}</span>
      <svg aria-hidden="true" viewBox="0 0 100 8" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[.21em] w-full">
        <path d="M2 5.2 C 18 3.4, 30 6.4, 48 4.6 S 80 3.2, 98 4.8" fill="none" stroke="currentColor" strokeWidth={size === "open" ? 4 : 3.2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </span>
  );
}
