"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { Check, UserCheck } from "lucide-react";
import { useState } from "react";
import { ActionPair } from "@/components/parts/ActionPair";
import { Avatar } from "@/components/parts/Avatar";
import { ChoiceRow } from "@/components/parts/ChoiceRow";
import { DoneCard } from "@/components/parts/DoneCard";
import { EmailField } from "@/components/parts/EmailField";
import { BottomSheet } from "@/components/parts/Overlay";
import { Problem } from "@/components/parts/SignedOutCard";
import { TextField } from "@/components/parts/TextField";
import { useKept } from "@/hooks/useKept";
import { useEmailHere } from "@/hooks/useEmailHere";
import { crewPeopleAgain } from "@/lib/crewChange";
import { showToast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import { CREW_REFUSAL_WORD, MEMBERS_WORD, SHEET_WORD } from "@/lib/vocabulary";
import type { AppRouter } from "@/server/router";
import { Failed } from "./Failed";
import { More, type Crew, type Waiting } from "./Members";
import { CopyTheirs, LONGEST } from "./MemberSheets";

type Out = inferRouterOutputs<AppRouter>;
export type Past = Out["people"]["past"]["people"][number];
interface Done { id: string; name: string; sameName?: boolean; /** Their invite is being emailed. */ sent: boolean }
/** Somebody new, and nobody who was in the crew. */
const NEW = "new";

const yearOf = (day: string | null) => (day ? new Date(day).getFullYear() : null);
export const pastLine = (p: Past) => MEMBERS_WORD.pastLine(p.games, yearOf(p.lastPlayed));

/** What a change to who is in the crew makes old. Past members isn't live, so whoever changes it reads it again. */
function usePeopleChanged(crewId: string) {
  const queries = useQueryClient();
  const { people } = trpc.useUtils();
  return () => {
    crewPeopleAgain(queries, crewId);
    void people.past.invalidate({ crewId });
  };
}

/** Who was just added, whether they were emailed, and their link. `off`, while the next one is typed: it keeps its room, so nothing moves. */
function Added({ done, off }: { done: Done | null; off: boolean }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 ${off ? "invisible" : ""}`}>
      <p role="status" className="flex min-w-0 flex-1 items-center gap-1.5 type-sub text-pen-text">
        {done && <><Check aria-hidden="true" size={14} strokeWidth={3} className="shrink-0" /><span className="min-w-0 break-words">{MEMBERS_WORD.added(done)}</span></>}
      </p>
      {done && <CopyTheirs key={done.id} personId={done.id} words />}
    </div>
  );
}

/** An admin adds people by email, one after another. */
export function AddSheet({ crewId, waiting, hasPast, onClose }: { crewId: string; waiting: Waiting[]; /** So a name can be a past member's. */ hasPast: boolean; onClose: () => void }) {
  const { client } = trpc.useUtils();
  const changed = usePeopleChanged(crewId);
  const [name, setName] = useKept("addName", "");
  const [typed, setTyped] = useKept("addEmail", "");
  const [done, setDone] = useState<Done | null>(null);
  /** Who had this name before, and which of them it is. */
  const [past, setPast] = useState<Past[]>([]);
  const [who, pick] = useState<string | null>(null);
  const called = name.trim();
  const add = useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: async ({ email, as }: { email: string; as: string | null }): Promise<Done | null> => {
      if (as && as !== NEW) {
        const { invite } = await client.people.inviteBack.mutate({ personId: as, email });
        return { id: as, name: past.find((p) => p.id === as)!.name, sent: invite === "queued" };
      }
      if (hasPast && !as) {
        const { people } = await client.people.past.query({ crewId, called });
        setPast(people);
        if (people.length) return null;
      }
      const added = await client.people.add.mutate({ crewId, name: called, email });
      return { id: added.id, name: called, sameName: !!added.sameName, sent: added.invite === "queued" };
    },
    onSuccess: (now) => {
      if (!now) return;
      setDone(now);
      setName("");
      setTyped("");
      setPast([]);
      pick(null);
      changed();
    },
  });
  const other = waiting.find((p) => p.email && p.email.toLowerCase() === typed.trim().toLowerCase());
  const { email, good, bad, says, problem } = useEmailHere(crewId, typed, { error: add.error as never, email: add.variables?.email }, other && MEMBERS_WORD.waitsAlready(other.name));
  const asks = past.length > 0;
  /** Nothing is typed, so it's ready for the next one. */
  const next = !called && !email;
  const ready = !!called && good && (!asks || !!who);
  const put = () => ready && !add.isPending && add.mutate({ email, as: who });
  return (
    <BottomSheet
      title={MEMBERS_WORD.addTitle} stays={!next} onClose={onClose}
      action={<ActionPair action={MEMBERS_WORD.add} cancel={done && next ? SHEET_WORD.done : undefined} off={!ready} busy={add.isPending} onAction={put} onCancel={onClose} />}
    >
      <form className="flex flex-col gap-2" onSubmit={(e) => {
        e.preventDefault();
        put();
      }}>
        <TextField
          aria-label={MEMBERS_WORD.name} placeholder={MEMBERS_WORD.name} maxLength={LONGEST} autoComplete="off" autoCapitalize="words" enterKeyHint="next" value={name}
          onChange={(e) => {
            setName(e.target.value);
            // It was about the other name.
            setPast([]);
            pick(null);
          }}
        />
        <EmailField aria-label={MEMBERS_WORD.email} placeholder={MEMBERS_WORD.email} value={typed} onChange={(e) => setTyped(e.target.value)} bad={bad} says={says} note={<Added done={done} off={!next} />} />
        <Problem error={problem} />
        {asks && (
          <>
            <p className="type-body-strong break-words">{MEMBERS_WORD.isThis(past[0].name)}</p>
            <div role="radiogroup" aria-label={MEMBERS_WORD.isThis(past[0].name)} className="flex flex-col gap-2">
              {past.map((p) => <ChoiceRow key={p.id} title={MEMBERS_WORD.yes} sub={past.length > 1 ? pastLine(p) : MEMBERS_WORD.gamesWith(p.games)} on={who === p.id} lead={<Avatar name={p.name} />} onPick={() => pick(p.id)} />)}
              <ChoiceRow title={MEMBERS_WORD.someoneNew} tall={false} on={who === NEW} onPick={() => pick(NEW)} />
            </div>
          </>
        )}
        <button type="submit" hidden />
      </form>
    </BottomSheet>
  );
}

/** A yes or a no to someone who waits. `called`: who they are as a past member. */
export function useAnswer(crewId: string, person: Waiting, onDone?: () => void) {
  const { client, crewPage } = trpc.useUtils();
  const changed = usePeopleChanged(crewId);
  return useMutation({
    mutationFn: ({ called: _, ...answer }: { approve: boolean; asPast?: string; called?: string }) => client.people.review.mutate({ personId: person.id, ...answer }),
    meta: { suppressErrorToast: true },
    // Refused, another admin may have answered first: then they aren't here any more.
    onSettled: changed,
    onSuccess: ({ invite }, { approve, called }) => {
      if (approve && !person.byLink) showToast(MEMBERS_WORD.yesDone(called ?? person.name, invite === "queued"), "info");
      void crewPage.list.invalidate();
      onDone?.();
    },
  });
}

/** Nobody can be added while someone else here has their email, so all that is left is Dismiss (Zach, 1 Jan). */
export const isTaken = (error: { message: string } | null) => error?.message === CREW_REFUSAL_WORD.email_in_crew;

/** Before a yes, in a crew with past members: they may be one of them. */
export function AnswerSheet({ crew, person, onClose }: { crew: Crew; person: Waiting; onClose: () => void }) {
  const past = trpc.people.past.useInfiniteQuery({ crewId: crew.id }, { staleTime: 0, getNextPageParam: (last) => last.nextCursor });
  const [who, pick] = useState(NEW);
  const answer = useAnswer(crew.id, person, onClose);
  const taken = isTaken(answer.error);
  const people = past.data?.pages.flatMap((p) => p.people) ?? [];
  const [title, action] = person.byLink ? [MEMBERS_WORD.letTitle, MEMBERS_WORD.let] : [MEMBERS_WORD.inviteTitle, MEMBERS_WORD.invite];
  return (
    <BottomSheet
      title={title(person.name, crew.name)} onClose={onClose}
      action={<ActionPair action={taken ? MEMBERS_WORD.dismiss : action} busy={answer.isPending || answer.isSuccess} onAction={() => answer.mutate(taken ? { approve: false } : { approve: true, ...(who !== NEW && { asPast: who, called: people.find((p) => p.id === who)?.name }) })} onCancel={onClose} />}
    >
      <p className="type-sub break-words text-quiet">{MEMBERS_WORD.wasIn(person.name)}</p>
      <div role="radiogroup" aria-label={MEMBERS_WORD.wasIn(person.name)} className="flex flex-col gap-2">
        <ChoiceRow title={MEMBERS_WORD.someoneNew} on={who === NEW} lead={<Avatar name={person.name} />} onPick={() => pick(NEW)} />
        {people.map((p) => <ChoiceRow key={p.id} title={p.name} sub={MEMBERS_WORD.pastGames(p.games)} on={who === p.id} lead={<Avatar name={p.name} />} onPick={() => pick(p.id)} />)}
      </div>
      {past.error && !past.data && <Failed onRetry={() => void past.refetch()} />}
      <More list={past} />
      <Problem error={answer.error} />
    </BottomSheet>
  );
}

/** A past member, invited again as the same person. */
export function BackSheet({ crew, person, onClose }: { crew: Crew; person: Past; onClose: () => void }) {
  const changed = usePeopleChanged(crew.id);
  const [typed, setTyped] = useKept("backEmail", "");
  const back = trpc.people.inviteBack.useMutation({ meta: { suppressErrorToast: true }, onSuccess: changed });
  const { email, good, bad, says, problem } = useEmailHere(crew.id, typed, { error: back.error, email: back.variables?.email });
  const put = () => good && !back.isPending && back.mutate({ personId: person.id, email });
  if (back.isSuccess) {
    return <BottomSheet title={MEMBERS_WORD.backTitle(person.name)} onClose={onClose}><DoneCard icon={UserCheck} title={MEMBERS_WORD.backDone(person.name)} sub={MEMBERS_WORD.next(back.data.invite === "queued")}><CopyTheirs personId={person.id} /></DoneCard></BottomSheet>;
  }
  return (
    <BottomSheet title={MEMBERS_WORD.backTitle(person.name)} stays={!!email} onClose={onClose} action={<ActionPair action={MEMBERS_WORD.invite} off={!good} busy={back.isPending} onAction={put} onCancel={onClose} />}>
      <form className="flex flex-col gap-2" onSubmit={(e) => {
        e.preventDefault();
        put();
      }}>
        {person.games > 0 && <p className="type-sub break-words text-quiet">{MEMBERS_WORD.backLine(person.name, crew.name)}</p>}
        <EmailField aria-label={MEMBERS_WORD.email} placeholder={MEMBERS_WORD.email} value={typed} onChange={(e) => setTyped(e.target.value)} bad={bad} says={says} />
        <Problem error={problem} />
      </form>
    </BottomSheet>
  );
}
