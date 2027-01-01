"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ActionPair } from "@/components/parts/ActionPair";
import { Avatar } from "@/components/parts/Avatar";
import { Button, TextButton } from "@/components/parts/Button";
import { CopyLink } from "./CopyLink";
import { Choice } from "@/components/parts/Choice";
import { ChoiceRow } from "@/components/parts/ChoiceRow";
import { ConfirmCard } from "@/components/parts/ConfirmCard";
import { MemberFace } from "@/components/parts/MemberRow";
import { BottomSheet, UNDER_SAVE } from "@/components/parts/Overlay";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { TextField } from "@/components/parts/TextField";
import { leaveForGood } from "@/hooks/goUp";
import { useKept } from "@/hooks/useKept";
import { crewPeopleAgain } from "@/lib/crewChange";
import { CREW_ROLES, type CrewRole } from "@/lib/storedNames";
import { trpc } from "@/lib/trpc-client";
import { looksLikeEmail } from "@/lib/typedEmail";
import { CREW_REFUSAL_WORD, MEMBERS_WORD } from "@/lib/vocabulary";
import { Problem, problemOf } from "@/components/parts/SignedOutCard";
import { faceOf, inviteState, type Crew, type Member } from "./Members";
import { crewPath, CREWS } from "./paths";

export const LONGEST = 80;

/** The person at the top of their own sheet. */
const Head = ({ person, line }: { person: Member; line?: string | null }) => (
  <div className="mb-1 flex items-center gap-3">
    <MemberFace face={faceOf(person)} size={48} />
    <div className="flex min-w-0 flex-col gap-0.5">
      <h2 className="truncate type-sheet-title">{person.name}</h2>
      {line && <p className="type-sub wrap-anywhere text-quiet">{line}</p>}
    </div>
  </div>
);

function NameHere({ label = MEMBERS_WORD.nameHere, name, onName, onEnter }: { label?: string; name: string; onName: (name: string) => void; onEnter: () => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <SectionLabel>{label}</SectionLabel>
      <TextField aria-label={label} maxLength={LONGEST} autoComplete="off" autoCapitalize="words" enterKeyHint="done" value={name} onChange={(e) => onName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onEnter()} />
    </div>
  );
}

/** Copies the link that lets one invited person in. */
export function CopyTheirs({ personId, words }: { personId: string; words?: boolean }) {
  const { client } = trpc.useUtils();
  return <CopyLink words={words} label={MEMBERS_WORD.copyTheirs} token={async () => (await client.crewInvites.forPerson.mutate({ personId })).token} />;
}
/** The same, on their own sheet. */
function TheirLink({ person }: { person: Member }) {
  if (person.declinedAt) return <p className="type-sub text-quiet">{CREW_REFUSAL_WORD.invite_declined}</p>;
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      <CopyTheirs personId={person.id} />
      <span className="type-sub break-words text-quiet">{MEMBERS_WORD.onlyFor(person.name)}</span>
    </div>
  );
}

/** One person, for an admin: their name here, their role, and taking them out. */
export function PersonSheet({ person, line, crew, onClose }: { person: Member; /** Under their name, once they've joined. */ line: string | null; crew: Crew; onClose: () => void }) {
  const queries = useQueryClient();
  const { client } = trpc.useUtils();
  /** Saved here, before the list has it. */
  const [saved, setSaved] = useState<string | null>(null);
  const was = saved ?? person.name;
  // Null until it's changed, and when it's put back: what somebody else changes meanwhile isn't a change of mine.
  const [typed, type] = useKept<string | null>("memberName", null);
  const [picked, pick] = useKept<CrewRole | null>("memberRole", null);
  const [name, role] = [typed ?? was, picked ?? person.role];
  const [renamed, moved] = [name.trim() !== was, role !== person.role];
  const [asking, ask] = useState(false);
  const invited = person.state === "pending";
  const done = { meta: { suppressErrorToast: true }, onSettled: () => crewPeopleAgain(queries, crew.id), onSuccess: onClose };
  const save = useMutation({
    ...done,
    mutationFn: async () => {
      if (renamed) {
        await client.people.rename.mutate({ personId: person.id, name: name.trim() });
        setSaved(name.trim());
      }
      if (moved) await client.people.setRole.mutate({ personId: person.id, role });
    },
  });
  const remove = useMutation({ ...done, mutationFn: () => client.people.remove.mutate({ personId: person.id }) });
  const busy = save.isPending || remove.isPending;
  const changed = renamed || moved;
  const ready = !!name.trim() && changed;
  const onlyName = !!save.error && saved !== null && !renamed && moved;
  return (
    <BottomSheet
      title={person.name} stays={changed}
      head={<Head person={person} line={invited ? [person.email, inviteState(person).says].filter(Boolean).join(" \u00b7 ") : line} />}
      onClose={onClose}
      action={asking ? null : (
        <>
          <ActionPair action={MEMBERS_WORD.save} off={!ready} busy={busy} onAction={() => save.mutate()} onCancel={onClose} />
          <TextButton danger className={UNDER_SAVE} disabled={busy} onClick={() => ask(true)}>{MEMBERS_WORD.removeFrom}</TextButton>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        <NameHere name={name} onName={(n) => type(n === was ? null : n)} onEnter={() => ready && !busy && !asking && save.mutate()} />
        {invited && <TheirLink person={person} />}
        <div className="flex flex-col gap-1.5">
          <SectionLabel>{MEMBERS_WORD.role}</SectionLabel>
          <div role="radiogroup" aria-label={MEMBERS_WORD.role} className="flex gap-2">
            {[...CREW_ROLES].sort((a) => (a === "member" ? -1 : 1)).map((r) => <Choice key={r} label={MEMBERS_WORD.roles[r]} on={r === role} onPick={() => pick(r === person.role ? null : r)} />)}
          </div>
          <p className="type-sub text-quiet">{MEMBERS_WORD.roleLine[role]}{role === "admin" && invited && ` ${MEMBERS_WORD.roleLine.adminLater}`}</p>
        </div>
        {asking && (
          <ConfirmCard
            question={MEMBERS_WORD.removeAsk(person.name, crew.name)} line={invited ? MEMBERS_WORD.removeInvitedLine : MEMBERS_WORD.removeLine(person.name, crew.name)} action={MEMBERS_WORD.remove}
            problem={problemOf(remove.error, MEMBERS_WORD.notRemoved)} busy={busy} onConfirm={() => remove.mutate()} onCancel={() => ask(false)}
          />
        )}
        {!asking && (onlyName ? <p role="alert" className="type-sub text-danger-text">{MEMBERS_WORD.onlyName}</p> : <Problem error={save.error} />)}
      </div>
    </BottomSheet>
  );
}

/** My own row: my name in this crew. */
export function MySheet({ person, line, crewId, onClose }: { person: Member; line: string | null; crewId: string; onClose: () => void }) {
  const queries = useQueryClient();
  const [typed, type] = useKept<string | null>("myCrewName", null);
  const name = typed ?? person.name;
  const changed = name.trim() !== person.name;
  const save = trpc.people.rename.useMutation({ meta: { suppressErrorToast: true }, onSettled: () => crewPeopleAgain(queries, crewId), onSuccess: onClose });
  const ready = !!name.trim() && changed;
  const put = () => ready && !save.isPending && save.mutate({ personId: person.id, name: name.trim() });
  return (
    <BottomSheet title={person.name} stays={changed} head={<Head person={person} line={line} />} onClose={onClose} action={<ActionPair action={MEMBERS_WORD.save} off={!ready} busy={save.isPending} onAction={put} onCancel={onClose} />}>
      <div className="flex flex-col gap-3">
        <NameHere label={MEMBERS_WORD.myNameHere} name={name} onName={(n) => type(n === person.name ? null : n)} onEnter={put} />
        <Problem error={save.error} />
      </div>
    </BottomSheet>
  );
}

/** Leave, asked. Its only admin chooses another first (D47). */
export function Leave({ crew, onlyAdmin, onChoose, onLeaving, onCancel }: { crew: Crew; onlyAdmin: boolean; onChoose: () => void; onLeaving: (leaving: boolean) => void; onCancel: () => void }) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const leave = trpc.people.leave.useMutation({
    meta: { suppressErrorToast: true },
    // The crew can't be seen the moment this is done, and its page would say so on the way out.
    onMutate: () => onLeaving(true),
    onError: () => onLeaving(false),
    onSuccess: () => {
      leaveForGood(router, crewPath(crew.id), CREWS);
      for (const read of [utils.crewPage.list, utils.crews.mine, utils.home, utils.play]) void read.invalidate();
    },
  });
  if (onlyAdmin) return <ConfirmCard settle question={MEMBERS_WORD.leaveAsk(crew.name)} line={MEMBERS_WORD.onlyAdmin} action={MEMBERS_WORD.choose} onConfirm={onChoose} onCancel={onCancel} />;
  return (
    <ConfirmCard
      tone="neutral" question={MEMBERS_WORD.leaveAsk(crew.name)} line={MEMBERS_WORD.leaveLine(crew.name)} action={MEMBERS_WORD.leaveDo} problem={problemOf(leave.error, MEMBERS_WORD.notLeft)}
      busy={leave.isPending || leave.isSuccess} onConfirm={() => leave.mutate({ crewId: crew.id })} onCancel={onCancel}
    />
  );
}

/** Who runs the crew once its only admin has left. Only someone who has joined can. */
export function ChooseAdmin({ crewId, people, more, onMade, onClose }: { crewId: string; people: Member[]; more: ReactNode; onMade: () => void; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [picked, pick] = useState<string | null>(null);
  const one = people.find((p) => p.id === picked) ?? people[0];
  const make = trpc.people.setRole.useMutation({
    meta: { suppressErrorToast: true },
    onSuccess: async () => {
      // Read before leaving is asked again, or it would still say there is no other admin.
      await utils.people.members.invalidate({ crewId });
      onMade();
    },
  });
  const busy = make.isPending || make.isSuccess;
  return (
    <BottomSheet title={MEMBERS_WORD.choose} onClose={onClose} action={one ? <Button size="full" disabled={busy} onClick={() => make.mutate({ personId: one.id, role: "admin" })}>{MEMBERS_WORD.make(one.name)}</Button> : null}>
      <div role="radiogroup" aria-label={MEMBERS_WORD.choose} className="flex flex-col gap-2">
        {people.map((p) => <ChoiceRow key={p.id} title={p.name} on={p.id === one?.id} lead={<Avatar {...faceOf(p)} />} onPick={() => pick(p.id)} />)}
      </div>
      {more}
      <Problem error={make.error} />
    </BottomSheet>
  );
}

/** From a member: an admin decides. */
export function SuggestSheet({ crew, admin, onClose }: { crew: Crew; admin: string | null; onClose: () => void }) {
  const queries = useQueryClient();
  const [name, setName] = useKept("suggestName", "");
  const [email, setEmail] = useKept("suggestEmail", "");
  const send = trpc.people.suggest.useMutation({ meta: { suppressErrorToast: true }, onSuccess: () => {
    crewPeopleAgain(queries, crew.id);
    onClose();
  } });
  const ready = !!name.trim() && looksLikeEmail(email) && !send.isPending;
  const put = () => ready && send.mutate({ crewId: crew.id, name: name.trim(), email: email.trim() });
  return (
    <BottomSheet title={MEMBERS_WORD.suggestFor(crew.name)} stays={!!(name.trim() || email.trim())} onClose={onClose} action={<ActionPair action={MEMBERS_WORD.sendTo(admin)} off={!ready && !send.isPending} busy={send.isPending} onAction={put} onCancel={onClose} />}>
      <form className="flex flex-col gap-2" onSubmit={(e) => {
        e.preventDefault();
        put();
      }}>
        <TextField autoFocus aria-label={MEMBERS_WORD.name} placeholder={MEMBERS_WORD.name} maxLength={LONGEST} autoComplete="off" autoCapitalize="words" enterKeyHint="next" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField type="email" inputMode="email" aria-label={MEMBERS_WORD.email} placeholder={MEMBERS_WORD.email} maxLength={320} autoComplete="off" autoCapitalize="none" enterKeyHint="send" value={email} onChange={(e) => setEmail(e.target.value)} />
        <p className="type-sub text-quiet">{MEMBERS_WORD.decides(admin, name.trim())}</p>
        <Problem error={send.error} />
        <button type="submit" hidden />
      </form>
    </BottomSheet>
  );
}
