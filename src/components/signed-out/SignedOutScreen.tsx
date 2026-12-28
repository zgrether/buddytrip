import Link from "next/link";
import type { ReactNode } from "react";
import { HeaderBand } from "@/components/parts/HeaderBand";
import { Wordmark } from "@/components/parts/Wordmark";
import { HOME } from "@/components/play/paths";

/** `ds.signed_out_bar` over a column on a wide screen, and the ordinary band on a phone. For anyone who isn't in yet. */
export function SignedOutScreen({ children, ...band }: Pick<Parameters<typeof HeaderBand>[0], "title" | "back" | "onBack"> & { children?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-page text-ink">
      <div className="lg:hidden"><HeaderBand {...band} /></div>
      <div className="hidden h-[72px] shrink-0 items-center bg-band px-7 lg:flex"><Link href={HOME}><Wordmark size={30} /></Link></div>
      <main className="mx-auto flex w-full flex-1 flex-col gap-4 px-4 pt-5 pb-[max(20px,env(safe-area-inset-bottom))] lg:max-w-[440px] lg:flex-none lg:px-0 lg:pt-12">{children}</main>
    </div>
  );
}

/** What a step asks, and a line under it. */
export function StepTitle({ children, line }: { children: ReactNode; line?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 pb-1">
      <h2 className="type-title">{children}</h2>
      {line && <p className="type-body break-words text-quiet">{line}</p>}
    </div>
  );
}

/** What went wrong, read out as it appears. */
export const Problem = ({ children }: { children?: ReactNode }) => <p role="alert" className="type-body text-danger-text empty:hidden">{children}</p>;
