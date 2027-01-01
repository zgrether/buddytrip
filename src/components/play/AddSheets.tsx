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
import { useSettled } from "@/hooks/useSettled";
import { crewPeopleAgain } from "@/lib/crewChange";
import { trpc } from "@/lib/trpc-client";
import { looksLikeEmail } from "@/lib/typedEmail";
import { CREW_REFUSAL_WORD, MEMBERS_WORD, SHEET_WORD } from "@/lib/vocabulary";
import type { AppRouter } from "@/server/router";
import { Failed } from "./Failed";
import { More, type Crew, type Waiting } from "./Members";
import { CopyTheirs, LONGEST } from "./MemberSheets";

type Out = inferRouterOutputs<AppRouter>;
export type Past = Out["people"]["past"]["people"][number];
interface Done { id: string; name: string; sameName?: boolean }
/** Somebody new, and nobody who was in the crew. */
const NEW = "new";

const yearOf = (day: string | null) => (day ? new Date(day).getFullYear() : null);
export const pastLine = (p: Past) => MEMBERS_WORD.pastLine(p.games, yearOf(p.lastPlayed));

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

/** Who was just added, and their link. `off`, while the next one is typed: it keeps its room, so nothing moves. */
function Added({ done, off }: { done: Done | null; off: boolean }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 ${off ? "invisible" : ""}`}>
      <p role="status" className="flex min-w-0 flex-1 items-center gap-1.5 type-sub text-pen-text">
        {done && <><Check aria-hidden="true" size={14} strokeWidth={3} className="shrink-0" /><span className="min-w-0 break-words">{(done.sameName ? MEMBERS_WORD.addedSameName : MEMBERS_WORD.added)(done.name)}</span></>}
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
        await client.people.inviteBack.mutate({ personId: as, email });
        const back = past.find((p) => p.id === as)!.name;
        return { id: as, name: back };
      }
      if (hasPast && !as) {
        const { people } = await client.people.past.query({ crewId, called });
        setPast(people);
        if (people.length) return null;
      }
      const added = await client.people.add.mutate({ crewId, name: called, email });
      return { id: added.id, name: called, sameName: !!added.sameName };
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
  const taken = isTaken(answer.error);
  const people = past.data?.pages.flatMap((p) => p.people) ?? [];
  const [title, action] = person.byLink ? [MEMBERS_WORD.letTitle, MEMBERS_WORD.let] : [MEMBERS_WORD.inviteTitle, MEMBERS_WORD.invite];
  return (
    <BottomSheet
      title={title(person.name, crew.name)} onClose={onClose}
      action={<ActionPair action={taken ? MEMBERS_WORD.dismiss : action} busy={answer.isPending || answer.isSuccess} onAction={() => answer.mutate(taken ? { approve: false } : { approve: true, ...(who !== NEW && { asPast: who }) })} onCancel={onClose} />}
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
    return <BottomSheet title={MEMBERS_WORD.backTitle(person.name)} onClose={onClose}><DoneCard icon={UserCheck} title={MEMBERS_WORD.backDone(person.name)} sub={MEMBERS_WORD.onlyFor(person.name)}><CopyTheirs personId={person.id} /></DoneCard></BottomSheet>;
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
