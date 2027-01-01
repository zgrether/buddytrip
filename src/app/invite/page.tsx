import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { crewPath } from "@/components/play/paths";
import { PlayFrame } from "@/components/play/PlayFrame";
import { InviteFailed, InviteScreen } from "@/components/signed-out/InviteScreen";
import { inviteView, type InviteView } from "@/server/lib/invitePage";
import { createTRPCContext } from "@/server/trpc";

export const dynamic = "force-dynamic";
/** The address of this page lets someone in, so it isn't handed to the next site or a search engine. */
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Opening it changes nothing. */
export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token?: string | string[]; problem?: string | string[] }> }) {
  const { token, problem } = await searchParams;
  let view: InviteView;
  try {
    view = await inviteView(await createTRPCContext(), token);
  } catch (e) {
    console.error("[invite] couldn't read:", e instanceof Error ? e.message : e);
    return <InviteFailed />;
  }
  if (view.shows === "crew") redirect(crewPath(view.crewId));
  const screen = <InviteScreen key={view.shows} token={token as string} view={view} problem={problem === "google" || problem === "closed" ? problem : null} />;
  return view.shows === "mine" || view.shows === "other" || view.shows === "alreadyIn" || view.shows === "ask" || view.shows === "asked" ? <PlayFrame>{screen}</PlayFrame> : screen;
}
