"use client";

import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button, buttonLook } from "@/components/parts/Button";
import { crewJoinedPath, crewPath, invitePath } from "@/components/play/paths";
import { useAsSignedOut } from "@/hooks/useAsSignedOut";
import { stepOverlay, useOverlay } from "@/hooks/useOverlay";
import { signOutHere } from "@/lib/signOutHere";
import { trpc } from "@/lib/trpc-client";
import { INVITE_PAGE_WORD, SHEET_WORD, SIGN_IN_WORD } from "@/lib/vocabulary";
import { welcomePath } from "@/lib/welcome";
import type { InviteView } from "@/server/lib/invitePage";
import { AtTheEnd, LinkScreen, Says, type LinkCrew } from "./LinkScreen";
import { LOGIN } from "./paths";
import { SignIn, type SignInProps } from "./SignIn";
import { Problem, StepTitle } from "./SignedOutScreen";

type Shown = Exclude<InviteView, { shows: "crew" }>;

/** `/invite`: one person's invite (p3-InviteJoin, Code, In, Other and AlreadyIn), and the crew's link (p-JoinAsk, p3-JoinSignIn, p-JoinAskIn and p-JoinAsked). */
export function InviteScreen({ token, view, problem }: { token: string; view: Shown; problem: SignInProps["problem"] }) {
  if (view.shows === "dead") return <LinkScreen><Says title={INVITE_PAGE_WORD.dead}>{INVITE_PAGE_WORD.deadLine}</Says></LinkScreen>;
  if (view.shows === "used") {
    return (
      <LinkScreen crew={view.crew}>
        <Says title={INVITE_PAGE_WORD.used}>{INVITE_PAGE_WORD.usedLine(view.crew.name)}</Says>
        {/* It may be their own, and then signing in opens the crew. */}
        {!view.signedIn && <AtTheEnd><Link href={`${LOGIN}?next=${encodeURIComponent(invitePath(token))}`} className={buttonLook("outline", "full")}>{SIGN_IN_WORD.signIn}</Link></AtTheEnd>}
      </LinkScreen>
    );
  }
  if (view.shows === "askSignIn") return <SignInToAsk token={token} crew={view.crew} problem={problem} />;
  if (view.shows === "ask") return <Ask token={token} crew={view.crew} />;
  if (view.shows === "asked") {
    return (
      <LinkScreen crew={view.crew} tabs>
        <div className="flex flex-col items-center gap-2 pt-1.5 text-center">
          <Check aria-hidden="true" size={28} strokeWidth={3} className="text-pen-text" />
          <h1 className="type-sheet-title">{INVITE_PAGE_WORD.asked}</h1>
          <p className="type-body text-balance text-quiet">{INVITE_PAGE_WORD.askedLine}</p>
        </div>
      </LinkScreen>
    );
  }
  return view.shows === "signIn" ? <SignInToJoin token={token} view={view} problem={problem} /> : <SignedIn token={token} view={view} />;
}

function SignInToJoin({ token, view, problem }: { token: string; view: Extract<Shown, { shows: "signIn" }>; problem: SignInProps["problem"] }) {
  const accept = trpc.crewInvites.acceptIfMine.useMutation({ meta: { suppressErrorToast: true } });
  const here = invitePath(token);
  return (
    <SignIn
      problem={problem}
      to={here}
      // They're signed in whatever this answers, and this same page then has the Join button.
      onCode={() => accept.mutateAsync({ token }).then((joined) => (joined ? welcomePath(crewJoinedPath(joined.crewId)) : here), () => here)}
      head={<StepTitle line={INVITE_PAGE_WORD.signIn}>{INVITE_PAGE_WORD.invited(view.by)}</StepTitle>}
      frame={(step) => <LinkScreen crew={view.crew}>{step}</LinkScreen>}
    />
  );
}

function SignedIn({ token, view }: { token: string; view: Extract<Shown, { shows: "mine" | "other" | "alreadyIn" }> }) {
  const router = useRouter();
  const { refused, turning } = useAsSignedOut();
  const join = trpc.crewInvites.accept.useMutation({
    meta: { suppressErrorToast: true },
    onError: refused,
    onSuccess: ({ crewId }) => router.replace(welcomePath(crewJoinedPath(crewId))),
  });
  const leave = useMutation({ networkMode: "always", mutationFn: signOutHere, onSuccess: () => router.refresh() });
  const busy = join.isPending || join.isSuccess || leave.isPending || leave.isSuccess || turning;
  const { crew } = view;
  const joinButton = (words: string) => <Button size="full" disabled={busy} onClick={() => join.mutate({ token })}>{words}</Button>;
  const switchButton = (hidden: string) => <Button kind="outline" size="full" disabled={busy} onClick={() => leave.mutate()}>{INVITE_PAGE_WORD.signInAs(hidden)}</Button>;
  return (
    <LinkScreen crew={crew} tabs>
      {view.shows === "mine" && <StepTitle line={INVITE_PAGE_WORD.joinAs(view.name)}>{INVITE_PAGE_WORD.invited(view.by)}</StepTitle>}
      {view.shows === "other" && <StepTitle line={INVITE_PAGE_WORD.sentTo(view.name, view.sentTo, view.me)}>{INVITE_PAGE_WORD.areYou(view.name)}</StepTitle>}
      {view.shows === "other" && <p className="type-body break-words text-quiet">{INVITE_PAGE_WORD.notYou(view.name)}</p>}
      {view.shows === "alreadyIn" && <StepTitle line={INVITE_PAGE_WORD.inAs(view.name, view.myName)}>{INVITE_PAGE_WORD.alreadyIn(crew.name)}</StepTitle>}
      <AtTheEnd>
        <Problem>{!turning && join.error && (join.error.data?.code === "CONFLICT" ? join.error.message : SHEET_WORD.notSaved)}</Problem>
        {view.shows === "mine" && joinButton(INVITE_PAGE_WORD.join)}
        {view.shows === "other" && joinButton(INVITE_PAGE_WORD.yes(view.name))}
        {view.shows === "alreadyIn" && <Link href={crewPath(view.crewId)} className={buttonLook("settle", "full")}>{INVITE_PAGE_WORD.goTo(crew.name)}</Link>}
        {view.shows !== "mine" && switchButton(view.sentTo)}
      </AtTheEnd>
    </LinkScreen>
  );
}

/** The step after the crew's link, signed out. */
const SIGN_IN = "sign-in";

const AskLine = () => <p className="text-center type-body text-quiet">{INVITE_PAGE_WORD.askLine}</p>;

/** The crew first, and then the same form as everywhere. A new account says its name before it asks, because the admin reads it (Zach, 31 Dec). */
function SignInToAsk({ token, crew, problem }: { token: string; crew: LinkCrew; problem: SignInProps["problem"] }) {
  const { open } = useOverlay();
  if (!open && !problem) {
    return (
      <LinkScreen crew={crew} dot>
        <AskLine />
        <AtTheEnd><Button size="full" onClick={() => stepOverlay(SIGN_IN)}>{INVITE_PAGE_WORD.ask}</Button></AtTheEnd>
      </LinkScreen>
    );
  }
  return (
    <SignIn
      problem={problem}
      to={welcomePath(invitePath(token))}
      head={<StepTitle line={INVITE_PAGE_WORD.askSignIn}>{INVITE_PAGE_WORD.ask}</StepTitle>}
      frame={(step) => <LinkScreen crew={crew}>{step}</LinkScreen>}
    />
  );
}

function Ask({ token, crew }: { token: string; crew: LinkCrew }) {
  const router = useRouter();
  // The page then answers what it is for them now: asked, or in the crew, or a link that has ended.
  // They have tapped Ask to join already, so signed out it opens at its ways to sign in.
  const { refused, turning } = useAsSignedOut(() => stepOverlay(SIGN_IN));
  const ask = trpc.crewInvites.ask.useMutation({ meta: { suppressErrorToast: true }, onSuccess: () => router.refresh(), onError: refused });
  return (
    <LinkScreen crew={crew} tabs>
      <AskLine />
      <AtTheEnd>
        <Problem>{!turning && ask.error && (ask.error.data?.code === "CONFLICT" ? ask.error.message : SHEET_WORD.notSaved)}</Problem>
        <Button size="full" disabled={ask.isPending || ask.isSuccess || turning} onClick={() => ask.mutate({ token })}>{INVITE_PAGE_WORD.ask}</Button>
      </AtTheEnd>
    </LinkScreen>
  );
}

/** It couldn't be read. That says nothing about the invite. */
export function InviteFailed() {
  const router = useRouter();
  const [trying, start] = useTransition();
  return (
    <LinkScreen>
      <Problem>{SHEET_WORD.notLoaded}</Problem>
      <Button kind="outline" size="full" disabled={trying} onClick={() => start(() => router.refresh())}>{SHEET_WORD.tryAgain}</Button>
    </LinkScreen>
  );
}
