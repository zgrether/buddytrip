"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useState } from "react";
import { Button, TextButton } from "@/components/parts/Button";
import { MemberList, MemberRow } from "@/components/parts/MemberRow";
import { RequestCard } from "@/components/parts/RequestCard";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { problemOf } from "@/components/parts/SignedOutCard";
import { useOverlay } from "@/hooks/useOverlay";
import { accountLine } from "@/lib/accountLine";
import { crewPeopleAgain } from "@/lib/crewChange";
import { LIVE_QUERY } from "@/lib/queryConfig";
import { sameNameLine } from "@/lib/sameNameLine";
import { trpc } from "@/lib/trpc-client";
import { CREWS_WORD, dayWords, MEMBERS_WORD, SHEET_WORD } from "@/lib/vocabulary";
import type { AppRouter } from "@/server/router";
import { Failed } from "./Failed";
import { ChooseAdmin, Leave, MySheet, PersonSheet, SuggestSheet } from "./MemberSheets";

type Out = inferRouterOutputs<AppRouter>;
export type Crew = Out["crews"]["get"];
export type Member = Out["people"]["members"]["people"][number];
type Waiting = Out["people"]["waiting"]["people"][number];

const PERSON = "person.";
const SUGGEST = "suggest";
const CHOOSE = "admin";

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
  const more = <More list={list} />;
  return (
    <Column>
      {!archived && <WaitingList crewId={crewId} manage={manage} admin={admin} waiting={waiting} />}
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
      {!about.alone && (asking ? <Leave crew={crew} onlyAdmin={onlyAdmin} onChoose={() => show(CHOOSE)} onLeaving={onLeaving} onCancel={() => ask(false)} /> : <TextButton className="self-center" onClick={() => ask(true)}>{MEMBERS_WORD.leave(crew.name)}</TextButton>)}

      {opened && (opened.id === meId
        ? <MySheet key={opened.id} person={opened} line={accountLine(opened, people)} crewId={crewId} onClose={close} />
        : manage && <PersonSheet key={opened.id} person={opened} line={accountLine(opened, people)} crew={crew} onClose={close} />)}
      {open === SUGGEST && !manage && !archived && <SuggestSheet crew={crew} admin={admin} onClose={close} />}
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

const Column = ({ children }: { children: React.ReactNode }) => <div className="flex w-full max-w-[576px] flex-col gap-3.5 max-xl:mx-auto">{children}</div>;

interface Paged { hasNextPage: boolean; isFetchingNextPage: boolean; isFetchNextPageError: boolean; fetchNextPage: () => unknown }
const More = ({ list }: { list: Paged }) => list.hasNextPage && (
  <Button kind="outline" size="full" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
    {list.isFetchingNextPage ? CREWS_WORD.loading : list.isFetchNextPageError ? SHEET_WORD.tryAgain : CREWS_WORD.more}
  </Button>
);

/** What an admin reads about an invite (CREW_PAGES.md 5b). Everyone else reads only that they haven't joined. */
export function inviteState(p: Member): { says: string; look: string } {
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
function WaitingList({ crewId, manage, admin, waiting }: { crewId: string; manage: boolean; admin: string | null; waiting: Paged & { data?: { pages: { people: Waiting[] }[] }; error: unknown; refetch: () => unknown } }) {
  const people = waiting.data?.pages.flatMap((p) => p.people) ?? [];
  if (waiting.error && !waiting.data) return <Failed onRetry={() => void waiting.refetch()} />;
  if (!people.length) return null;
  if (!manage) {
    return <MemberList label={MEMBERS_WORD.waitingFor(admin)}>{people.map((p) => <li key={p.id}><MemberRow face={{ id: p.id, name: p.name }} line={MEMBERS_WORD.youSuggested} /></li>)}</MemberList>;
  }
  return (
    <section className="flex flex-col gap-1.5">
      <SectionLabel>{MEMBERS_WORD.waiting}</SectionLabel>
      <ul className="flex flex-col gap-1.5">{people.map((p) => <li key={p.id}><Request crewId={crewId} person={p} /></li>)}</ul>
      <More list={waiting} />
    </section>
  );
}

function Request({ crewId, person }: { crewId: string; person: Waiting }) {
  const queries = useQueryClient();
  const { client, crewPage } = trpc.useUtils();
  const review = useMutation({
    mutationFn: (approve: boolean) => client.people.review.mutate({ personId: person.id, approve }),
    meta: { suppressErrorToast: true },
    // Refused, another admin may have answered first: then they aren't here any more.
    onSettled: () => crewPeopleAgain(queries, crewId),
    onSuccess: () => void crewPage.list.invalidate(),
  });
  return (
    <RequestCard
      id={person.id} name={person.name} line={[person.byLink ? MEMBERS_WORD.asked : MEMBERS_WORD.suggestedBy(person.suggestedBy), person.email].filter(Boolean).join(" \u00b7 ")}
      note={person.invitedAs ? MEMBERS_WORD.invitedAs(person.invitedAs) : undefined}
      yes={person.byLink ? MEMBERS_WORD.let : MEMBERS_WORD.invite} problem={problemOf(review.error)} busy={review.isPending || review.isSuccess} onDismiss={() => review.mutate(false)} onLet={() => review.mutate(true)}
    />
  );
}
