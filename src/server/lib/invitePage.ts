import { z } from "zod";
import type { LinkCrew } from "@/components/signed-out/LinkScreen";
import type { InviteAndMe, InvitePreview } from "../routers/crewInvites";
import type { TRPCContext } from "../trpc";
import { maybeRowOrThrow } from "./rowOrThrow";

/** What `/invite` shows, by who is asking (CREW_PAGES.md section 5e). Signed out, it never holds the invited person's name. */
export type InviteView =
  | { shows: "dead" }
  | { shows: "crew"; crewId: string }
  | { shows: "used"; crew: LinkCrew; signedIn: boolean }
  | { shows: "signIn"; crew: LinkCrew; by: string | null }
  | { shows: "mine"; crew: LinkCrew; by: string | null; name: string }
  | { shows: "other"; crew: LinkCrew; name: string; sentTo: string; me: string }
  /** The crew's own link: signed out, signed in, and waiting for an admin. */
  | { shows: "askSignIn"; crew: LinkCrew }
  | { shows: "ask"; crew: LinkCrew }
  | { shows: "asked"; crew: LinkCrew }
  | { shows: "alreadyIn"; crew: LinkCrew; crewId: string; name: string; sentTo: string; myName: string };

/** Changes nothing: mail scanners open every link in an email. Throws when it couldn't be read, which is never "dead". */
export async function inviteView({ supabase, user }: Pick<TRPCContext, "supabase" | "user">, asked: unknown): Promise<InviteView> {
  const token = z.uuid().safeParse(asked);
  if (!token.success) return { shows: "dead" };
  const about = { p_token: token.data };
  const [invite, me] = await Promise.all([
    supabase.rpc("invite_preview", about).maybeSingle<InvitePreview>().then((r) => maybeRowOrThrow(r, "invite")),
    user && supabase.rpc("invite_and_me", about).maybeSingle<InviteAndMe>().then((r) => maybeRowOrThrow(r, "invite")),
  ]);
  if (!invite) return { shows: "dead" };
  const crew = { name: invite.crew_name, color: invite.crew_color, mark: invite.crew_mark };
  const personal = invite.kind === "person";
  const live = invite.status === "ok" && personal;
  // Their own used invite, or any other old link to a crew they're in, opens it.
  if (!live && me?.crew_id) return { shows: "crew", crewId: me.crew_id };
  if (!personal) {
    // The last one a link let ask has used it up, and is still waiting.
    if (me?.asked && (invite.status === "ok" || invite.status === "used")) return { shows: "asked", crew };
    return invite.status === "ok" ? { shows: user ? "ask" : "askSignIn", crew } : { shows: "dead" };
  }
  if (invite.status === "used") return { shows: "used", crew, signedIn: !!user };
  if (!live) return { shows: "dead" };
  if (!user) return { shows: "signIn", crew, by: invite.inviter_name };
  // A live invite is for someone with a name and an address. Without them the read was wrong, not the invite.
  if (!me?.invited_as || !invite.person_name) throw new Error("the invite came back without who it's for");
  const name = invite.person_name;
  if (me.crew_id && me.my_name) return { shows: "alreadyIn", crew, crewId: me.crew_id, name, sentTo: me.invited_as, myName: me.my_name };
  if (me.is_mine) return { shows: "mine", crew, by: invite.inviter_name, name };
  return { shows: "other", crew, name, sentTo: me.invited_as, me: user.email ?? "" };
}
