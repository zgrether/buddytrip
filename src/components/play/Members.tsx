"use client";

import type { inferRouterOutputs } from "@trpc/server";
import { useState } from "react";
import Link from "next/link";
import { Share } from "lucide-react";
import { Button, TextButton } from "@/components/parts/Button";
import { InviteNudge } from "@/components/parts/InviteNudge";
import { MemberList, MemberRow } from "@/components/parts/MemberRow";
import { RequestCard } from "@/components/parts/RequestCard";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { problemOf } from "@/components/parts/SignedOutCard";
import { useOverlay } from "@/hooks/useOverlay";
import { accountLine } from "@/lib/accountLine";
import { LIVE_QUERY } from "@/lib/queryConfig";
import { sameNameLine } from "@/lib/sameNameLine";
import { trpc } from "@/lib/trpc-client";
import { CREWS_WORD, dayWords, MEMBERS_WORD, SHEET_WORD } from "@/lib/vocabulary";
import type { AppRouter } from "@/server/router";
import { Failed } from "./Failed";
import { SendSheet } from "./SendSheet";
import { ShareSheet } from "./ShareSheet";
import { AddSheet, AnswerSheet, isTaken, useAnswer } from "./AddSheets";
import { ChooseAdmin, Leave, MySheet, PersonSheet, SuggestSheet } from "./MemberSheets";
import { crewPastPath } from "./paths";

type Out = inferRouterOutputs<AppRouter>;
export type Crew = Out["crews"]["get"];
export type Member = Out["people"]["members"]["people"][number];
export type Waiting = Out["people"]["waiting"]["people"][number];

const PERSON = "person.";
const SUGGEST = "suggest";
const ADD = "add";
const SHARE = "share";
/** A yes to someone who waits, when they may have been in the crew before. */
const ANSWER = "answer.";
const CHOOSE = "admin";
const SEND = "send";
const FOLLOW = "follow";

export const faceOf = (p: Member) => ({ id: p.id, name: p.name, mark: p.account?.avatar_mark, photo: p.account?.avatar_url, pending: p.state === "pending" });

/** Who is in a crew and who waits to be. It fills whatever it's put in, and has no page of its own around it. */
export function Members({ crew, onLeaving }: { crew: Crew; onLeaving: (leaving: boolean) => void }) {
  const crewId = crew.id;
  const manage = crew.access === "manage";
  const archived = !!crew.archived_at;
  const { open, show, close } = useOverlay();
  const list = trpc.people.members.useInfiniteQuery({ crewId }, { ...LIVE_QUERY, getNextPageParam: (last) => last.nextCursor });
  const waiting = trpc.people.waiting.useInfiniteQuery({ crewId }, { ...LIVE_QUERY, getNextPageParam: (last) => last.nextCursor, enabled: !archived });
  /** Leave was tapped. */
  const [asking, ask] = useState(false);

  const about = list.data?.pages[0].about;
  if (!list.data || !about) return <Column>{list.error ? <Failed onRetry={() => void list.refetch()} /> : <p className="px-1 type-sub text-quiet">{CREWS_WORD.loading}</p>}</Column>;
  const people = list.data.pages.flatMap((p) => p.people);
  const { admins, meId } = about;
  const onlyAdmin = admins.length === 1 && admins[0].id === meId;
  /** Who decides, by name when there's one. */
  const admin = admins.length === 1 ? admins[0].name : null;
  const opened = open?.startsWith(PERSON) ? people.find((p) => p.id === open.slice(PERSON.length)) : undefined;
  const waits = waiting.data?.pages.flatMap((p) => p.people) ?? [];
  const answering = manage && !archived && open?.startsWith(ANSWER) ? waits.find((p) => p.id === open.slice(ANSWER.length)) : undefined;
  const more = <More list={list} />;
  return (
    <Column>
      {!archived && <WaitingList crewId={crewId} manage={manage} admin={admin} people={waits} waiting={waiting} onAsk={about.past ? (p) => show(ANSWER + p.id) : undefined} />}
      {!archived && about.ready > 0 && <InviteNudge says={MEMBERS_WORD.ready(about.ready)} action={MEMBERS_WORD.sendInvites} onAction={() => show(SEND)} />}
      {!archived && about.notYet > 0 && <InviteNudge says={MEMBERS_WORD.notYet(about.notYet)} action={MEMBERS_WORD.followUp} onAction={() => show(FOLLOW)} />}
      <div className="flex flex-col gap-2">
        <MemberList label={MEMBERS_WORD.count(about.total)}>
          {people.map((p) => (
            <li key={p.id}>
              <MemberRow mine={p.id === meId} face={faceOf(p)} chip={p.state === "member" && p.role === "admin" ? MEMBERS_WORD.admin : undefined} line={<Line person={p} people={people} manage={manage} />} onOpen={!archived && (manage || p.id === meId) ? () => show(PERSON + p.id) : undefined} />
            </li>
          ))}
        </MemberList>
        {more}
      </div>
      {!archived && !manage && <Button kind="add" size="full" aria-haspopup="dialog" onClick={() => show(SUGGEST)}>+ {MEMBERS_WORD.suggest}</Button>}
      {!archived && manage && (
        <div className="flex gap-2.5">
          <Button kind="add" size="full" className="min-w-0 flex-1 px-3!" aria-haspopup="dialog" onClick={() => show(ADD)}>+ {MEMBERS_WORD.addSomeone}</Button>
          <Button kind="add" size="full" className="shrink-0 px-4! whitespace-nowrap" aria-haspopup="dialog" onClick={() => show(SHARE)}><Share aria-hidden="true" size={18} className="shrink-0" />{MEMBERS_WORD.shareLink}</Button>
        </div>
      )}
      {!archived && about.past > 0 && <Link href={crewPastPath(crewId)} className="-mb-3.5 flex min-h-11 items-center self-center px-4 type-chip text-pen-text">{MEMBERS_WORD.pastLink(about.past)}</Link>}
      {!about.alone && (asking ? <Leave crew={crew} onlyAdmin={onlyAdmin} onChoose={() => show(CHOOSE)} onLeaving={onLeaving} onCancel={() => ask(false)} /> : <TextButton className="self-center" onClick={() => ask(true)}>{MEMBERS_WORD.leave(crew.name)}</TextButton>)}

      {opened && (opened.id === meId
        ? <MySheet key={opened.id} person={opened} line={accountLine(opened, people)} crewId={crewId} onClose={close} />
        : manage && <PersonSheet key={opened.id} person={opened} line={accountLine(opened, people)} crew={crew} onClose={close} />)}
      {open === SUGGEST && !manage && !archived && <SuggestSheet crew={crew} admin={admin} onClose={close} />}
      {open === ADD && manage && !archived && <AddSheet crewId={crewId} waiting={waits} hasPast={about.past > 0} onClose={close} />}
      {open === SHARE && manage && !archived && <ShareSheet crewId={crewId} onClose={close} />}
      {(open === SEND || open === FOLLOW) && manage && !archived && <SendSheet key={open} crewId={crewId} follow={open === FOLLOW} onClose={close} />}
      {answering && <AnswerSheet key={answering.id} crew={crew} person={answering} onClose={close} />}
      {open === CHOOSE && manage && (
        <ChooseAdmin
          crewId={crewId} people={people.filter((p) => p.state === "member" && p.id !== meId)} more={people.at(-1)?.state === "member" && more}
          // Leaving is what they came for, so it's asked again, and now it can be done.
          onMade={() => {
            ask(true);
            close();
          }}
          onClose={close}
        />
      )}
    </Column>
  );
}

export const Column = ({ children }: { children: React.ReactNode }) => <div className="flex w-full max-w-[576px] flex-col gap-3.5 max-xl:mx-auto">{children}</div>;

interface Paged { hasNextPage: boolean; isFetchingNextPage: boolean; isFetchNextPageError: boolean; fetchNextPage: () => unknown }
export const More = ({ list }: { list: Paged }) => list.hasNextPage && (
  <Button kind="outline" size="full" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
    {list.isFetchingNextPage ? CREWS_WORD.loading : list.isFetchNextPageError ? SHEET_WORD.tryAgain : CREWS_WORD.more}
  </Button>
);

/** What an admin reads about an invite (CREW_PAGES.md 5b). Everyone else reads only that they haven't joined. */
export function inviteState(p: Member): { says: string; look: string; /** Under their name, on their sheet. */ head: string } {
  const { says, look } = stateOf(p);
  const head = says[0].toUpperCase() + says.slice(1);
  return { says, look, head: p.invited_at && !p.declinedAt && !p.sendState ? `${head} \u00b7 ${MEMBERS_WORD.notJoined}` : head };
}
function stateOf(p: Member): { says: string; look: string } {
  if (p.declinedAt) return { says: MEMBERS_WORD.declinedOn(dayWords(new Date(p.declinedAt))), look: "" };
  if (p.sendState === "sending") return { says: MEMBERS_WORD.sending, look: "" };
  if (p.sendState === "failed") return { says: MEMBERS_WORD.notSent, look: "text-danger-text" };
  if (p.invited_at) return { says: MEMBERS_WORD.invitedOn(dayWords(new Date(p.invited_at))), look: "text-pen-text" };
  return { says: MEMBERS_WORD.pending, look: "text-waiting-text" };
}
function Line({ person, people, manage }: { person: Member; people: Member[]; manage: boolean }) {
  if (person.state === "member") {
    const line = accountLine(person, people);
    return line && <span className={person.sameName ? "" : "block truncate"}>{line}</span>;
  }
  if (!manage) return [MEMBERS_WORD.notJoined, sameNameLine(person)].filter(Boolean).join(" \u00b7 ");
  const { says, look } = inviteState(person);
  return <>{person.email} <span className={look}>{"\u00b7"} {says}</span></>;
}

/** For an admin, everyone who waits for a yes. For a member, whoever they suggested. */
function WaitingList({ crewId, manage, admin, people, waiting, onAsk }: { crewId: string; manage: boolean; admin: string | null; people: Waiting[]; waiting: Paged & { data?: unknown; error: unknown; refetch: () => unknown }; /** Before a yes: the crew has past members. */ onAsk?: (person: Waiting) => void }) {
  if (waiting.error && !waiting.data) return <Failed onRetry={() => void waiting.refetch()} />;
  if (!people.length) return null;
  if (!manage) {
    return <MemberList label={MEMBERS_WORD.waitingFor(admin)}>{people.map((p) => <li key={p.id}><MemberRow face={{ id: p.id, name: p.name }} line={MEMBERS_WORD.youSuggested} /></li>)}</MemberList>;
  }
  return (
    <section className="flex flex-col gap-1.5">
      <SectionLabel>{MEMBERS_WORD.waiting}</SectionLabel>
      <ul className="flex flex-col gap-1.5">{people.map((p) => <li key={p.id}><Request crewId={crewId} person={p} onAsk={onAsk} /></li>)}</ul>
      <More list={waiting} />
    </section>
  );
}

function Request({ crewId, person, onAsk }: { crewId: string; person: Waiting; onAsk?: (person: Waiting) => void }) {
  const review = useAnswer(crewId, person);
  // Someone who is invited already is that person, and nobody else.
  const asks = person.invitedAs ? undefined : onAsk;
  return (
    <RequestCard
      id={person.id} name={person.name} line={[person.byLink ? MEMBERS_WORD.asked : MEMBERS_WORD.suggestedBy(person.suggestedBy), person.email].filter(Boolean).join(" \u00b7 ")}
      note={person.invitedAs ? MEMBERS_WORD.invitedAs(person.invitedAs) : undefined}
      yes={isTaken(review.error) ? undefined : person.byLink ? MEMBERS_WORD.let : MEMBERS_WORD.invite} problem={problemOf(review.error)} busy={review.isPending || review.isSuccess} onDismiss={() => review.mutate({ approve: false })} onLet={() => (asks ? asks(person) : review.mutate({ approve: true }))}
    />
  );
}
