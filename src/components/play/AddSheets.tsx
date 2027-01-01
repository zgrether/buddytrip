"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useState } from "react";
import { ActionPair } from "@/components/parts/ActionPair";
import { Avatar } from "@/components/parts/Avatar";
import { Button } from "@/components/parts/Button";
import { ChoiceRow } from "@/components/parts/ChoiceRow";
import { ConfirmCard } from "@/components/parts/ConfirmCard";
import { EmailField } from "@/components/parts/EmailField";
import { BottomSheet } from "@/components/parts/Overlay";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { Problem, problemOf } from "@/components/parts/SignedOutCard";
import { TextField } from "@/components/parts/TextField";
import { useKept } from "@/hooks/useKept";
import { useSettled } from "@/hooks/useSettled";
import { crewPeopleAgain } from "@/lib/crewChange";
import { trpc } from "@/lib/trpc-client";
import { looksLikeEmail } from "@/lib/typedEmail";
import { CREW_REFUSAL_WORD, MEMBERS_WORD } from "@/lib/vocabulary";
import type { AppRouter } from "@/server/router";
import { CopyLink } from "./CopyLink";
import { Failed } from "./Failed";
import { More, type Crew, type Waiting } from "./Members";
import { LONGEST, TheirLink } from "./MemberSheets";

type Out = inferRouterOutputs<AppRouter>;
export type Past = Out["people"]["past"]["people"][number];
interface Done { id: string; name: string; says: string }
/** Somebody new, and nobody who was in the crew. */
const NEW = "new";

const yearOf = (day: string | null) => (day ? new Date(day).getFullYear() : null);
export const pastLine = (p: Past) => MEMBERS_WORD.pastLine(p.games, yearOf(p.lastPlayed));

/** They're invited, and nothing was emailed: their link is how they hear of it. */
const Invited = ({ done }: { done: Done }) => (
  <div className="flex flex-col gap-2.5 rounded-[14px] bg-card p-3.5">
    <p role="status" className="type-body break-words">{done.says}</p>
    <TheirLink key={done.id} person={done} />
  </div>
);

/** What is known about an email typed for this crew. `refused`: what the server said about the last one it was sent. */
function useEmailHere(crewId: string, typed: string, refused: { error: { message: string; data?: { code?: string } | null } | null; email?: string }, mine?: string | null) {
  const email = typed.trim();
  const good = looksLikeEmail(email);
  const settled = useSettled(email);
  const check = trpc.people.checkEmail.useQuery({ crewId, email: settled }, { enabled: looksLikeEmail(settled) && !mine, staleTime: Infinity, retry: false });
  const no = refused.error?.data?.code === "CONFLICT" && refused.email === email ? refused.error.message : null;
  const bad = (good && mine) || no || null;
  const says = !bad && good && settled === email && check.data && check.data !== "unknown" ? check.data : null;
  return { email, good: good && !bad, bad, says, /** It isn't about the email. */ problem: no ? null : refused.error };
}

/** What a change to who is in the crew makes old. Past members isn't live, so whoever changes it reads it again. */
function usePeopleChanged(crewId: string) {
  const queries = useQueryClient();
  const { people } = trpc.useUtils();
  return () => {
    crewPeopleAgain(queries, crewId);
    void people.past.invalidate({ crewId });
  };
}

/** An admin adds people by email, or shares the crew's link. */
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
        await client.people.inviteBack.mutate({ personId: as, email });
        const back = past.find((p) => p.id === as)!.name;
        return { id: as, name: back, says: MEMBERS_WORD.added(back) };
      }
      if (hasPast && !as) {
        const { people } = await client.people.past.query({ crewId, called });
        setPast(people);
        if (people.length) return null;
      }
      const added = await client.people.add.mutate({ crewId, name: called, email });
      return { id: added.id, name: called, says: (added.sameName ? MEMBERS_WORD.addedSameName : MEMBERS_WORD.added)(called) };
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
  const ready = !!called && good && (!asks || !!who);
  const put = () => ready && !add.isPending && add.mutate({ email, as: who });
  return (
    <BottomSheet
      title={MEMBERS_WORD.addTitle} stays={!!(called || email)} onClose={onClose}
      action={asks ? <ActionPair action={MEMBERS_WORD.add} off={!ready} busy={add.isPending} onAction={put} onCancel={onClose} /> : undefined}
    >
      {done && <Invited done={done} />}
      <form className="flex flex-col gap-2" onSubmit={(e) => {
        e.preventDefault();
        put();
      }}>
        <TextField
          aria-label={MEMBERS_WORD.newName} placeholder={MEMBERS_WORD.newName} maxLength={LONGEST} autoComplete="off" autoCapitalize="words" enterKeyHint="next" value={name}
          onChange={(e) => {
            setName(e.target.value);
            // It was about the other name.
            setPast([]);
            pick(null);
          }}
        />
        <EmailField aria-label={MEMBERS_WORD.email} placeholder={MEMBERS_WORD.email} value={typed} onChange={(e) => setTyped(e.target.value)} bad={bad} says={says} />
        <Problem error={problem} />
        {asks ? (
          <>
            <p className="type-body-strong break-words">{MEMBERS_WORD.isThis(past[0].name)}</p>
            <div role="radiogroup" aria-label={MEMBERS_WORD.isThis(past[0].name)} className="flex flex-col gap-2">
              {past.map((p) => <ChoiceRow key={p.id} title={MEMBERS_WORD.yes} sub={past.length > 1 ? pastLine(p) : MEMBERS_WORD.gamesWith(p.games)} on={who === p.id} lead={<Avatar name={p.name} />} onPick={() => pick(p.id)} />)}
              <ChoiceRow title={MEMBERS_WORD.someoneNew} tall={false} on={who === NEW} onPick={() => pick(NEW)} />
            </div>
            <button type="submit" hidden />
          </>
        ) : <Button type="submit" kind="outline" size="full" disabled={!ready || add.isPending}>{MEMBERS_WORD.add}</Button>}
      </form>
      {!asks && <CrewLink crewId={crewId} />}
    </BottomSheet>
  );
}

/** The link to ask to join: copied, or ended for a new one. */
function CrewLink({ crewId }: { crewId: string }) {
  const { client } = trpc.useUtils();
  /** The one that was copied or made here, which a reset ends. */
  const [token, setToken] = useState<string | null>(null);
  const [asking, ask] = useState(false);
  const get = async () => {
    const { token: now } = await client.crewInvites.crewLink.mutate({ crewId });
    setToken(now);
    return now;
  };
  const reset = useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: async () => {
      // Kept for a second try, so that one never ends the new link.
      const replaces = token ?? (await get());
      return client.crewInvites.crewLink.mutate({ crewId, replaces });
    },
    onSuccess: ({ token: now }) => {
      setToken(now);
      ask(false);
    },
  });
  return (
    <div className="mt-1.5 flex flex-col gap-2">
      <SectionLabel>{MEMBERS_WORD.orLink}</SectionLabel>
      {asking ? (
        <ConfirmCard tone="neutral" question={MEMBERS_WORD.resetAsk} line={MEMBERS_WORD.resetLine} action={MEMBERS_WORD.reset} problem={problemOf(reset.error, MEMBERS_WORD.notReset)} busy={reset.isPending} onConfirm={() => reset.mutate()} onCancel={() => ask(false)} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <CopyLink key={reset.data?.token} label={MEMBERS_WORD.copyLink} token={get} />
            <Button kind="outline" onClick={() => ask(true)}>{MEMBERS_WORD.resetLink}</Button>
          </div>
          <p className="type-sub text-quiet">{MEMBERS_WORD.linkLine}</p>
          {reset.isSuccess && <p role="status" className="type-sub text-quiet">{MEMBERS_WORD.resetDone}</p>}
        </>
      )}
    </div>
  );
}

/** A yes or a no to someone who waits. */
export function useAnswer(crewId: string, personId: string, onDone?: () => void) {
  const { client, crewPage } = trpc.useUtils();
  const changed = usePeopleChanged(crewId);
  return useMutation({
    mutationFn: (answer: { approve: boolean; asPast?: string }) => client.people.review.mutate({ personId, ...answer }),
    meta: { suppressErrorToast: true },
    // Refused, another admin may have answered first: then they aren't here any more.
    onSettled: changed,
    onSuccess: () => {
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
  const answer = useAnswer(crew.id, person.id, onClose);
  const people = past.data?.pages.flatMap((p) => p.people) ?? [];
  const [title, action] = person.byLink ? [MEMBERS_WORD.letTitle, MEMBERS_WORD.let] : [MEMBERS_WORD.inviteTitle, MEMBERS_WORD.invite];
  return (
    <BottomSheet
      title={title(person.name, crew.name)} onClose={onClose}
      action={isTaken(answer.error) ? <Button kind="outline" size="full" onClick={() => answer.mutate({ approve: false })}>{MEMBERS_WORD.dismiss}</Button> : <Button size="full" disabled={answer.isPending || answer.isSuccess} onClick={() => answer.mutate({ approve: true, ...(who !== NEW && { asPast: who }) })}>{action}</Button>}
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
  if (back.isSuccess) {
    return <BottomSheet title={MEMBERS_WORD.backTitle(person.name)} onClose={onClose}><Invited done={{ id: person.id, name: person.name, says: MEMBERS_WORD.backDone(person.name) }} /></BottomSheet>;
  }
  return (
    <BottomSheet title={MEMBERS_WORD.backTitle(person.name)} stays={!!email} onClose={onClose} action={<Button size="full" type="submit" form="back" disabled={!good || back.isPending}>{MEMBERS_WORD.invite}</Button>}>
      <form id="back" className="flex flex-col gap-2" onSubmit={(e) => {
        e.preventDefault();
        if (good && !back.isPending) back.mutate({ personId: person.id, email });
      }}>
        {person.games > 0 && <p className="type-sub break-words text-quiet">{MEMBERS_WORD.backLine(person.name, crew.name)}</p>}
        <EmailField aria-label={MEMBERS_WORD.email} placeholder={MEMBERS_WORD.email} value={typed} onChange={(e) => setTyped(e.target.value)} bad={bad} says={says} />
        <Problem error={problem} />
      </form>
    </BottomSheet>
  );
}
