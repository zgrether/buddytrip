import type { Metadata } from "next";
import { StopScreen } from "@/components/signed-out/StopScreen";
import { STOP_WORD } from "@/lib/vocabulary";
import { hashInLink, isStopped } from "@/server/lib/stopLink";

export const dynamic = "force-dynamic";
/** The address of this page is the way to press its button, so it isn't handed to the next site or a search engine. */
export const metadata: Metadata = { title: STOP_WORD.ask, description: null, robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Opening it changes nothing: mail scanners open every link in an email. */
export default async function StopPage({ searchParams }: { searchParams: Promise<{ a?: string | string[]; s?: string | string[] }> }) {
  const { a, s } = await searchParams;
  let stopped: boolean | null;
  try {
    const hash = hashInLink({ a, s });
    stopped = hash === null ? null : await isStopped(hash);
  } catch (e) {
    console.error("[stop] couldn't read:", e instanceof Error ? e.message : e);
    return <StopScreen link={null} failed />;
  }
  if (stopped === null) return <StopScreen link={null} />;
  return <StopScreen link={{ a: a as string, s: s as string }} stopped={stopped} />;
}
