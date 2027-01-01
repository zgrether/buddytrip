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
import { EmailField } from "@/components/parts/EmailField";
import { MemberFace } from "@/components/parts/MemberRow";
import { BottomSheet, UNDER_SAVE } from "@/components/parts/Overlay";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { TextField } from "@/components/parts/TextField";
import { leaveForGood } from "@/hooks/goUp";
import { useEmailHere } from "@/hooks/useEmailHere";
import { useKept } from "@/hooks/useKept";
import { crewPeopleAgain } from "@/lib/crewChange";
import { CREW_ROLES, type CrewRole } from "@/lib/storedNames";
import { trpc } from "@/lib/trpc-client";
import { looksLikeEmail } from "@/lib/typedEmail";
import { CREW_REFUSAL_WORD, INVITE_SEND_WORD, MEMBERS_WORD, TRIED_TODAY_WORD } from "@/lib/vocabulary";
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

/** One person, for an admin: their name here, their email until they've joined, their role, and taking them out. */
export function PersonSheet({ person, line, crew, onClose }: { person: Member; /** Under their name, once they've joined. */ line: string | null; crew: Crew; onClose: () => void }) {
  const queries = useQueryClient();
  const { client } = trpc.useUtils();
  /** Saved here, before the list has it. */
  const [saved, setSaved] = useState<{ name?: string; role?: CrewRole; email?: string }>({});
  const was = { name: saved.name ?? person.name, role: saved.role ?? person.role, email: saved.email ?? person.email ?? "" };
  // Null until it's changed, and when it's put back: what somebody else changes meanwhile isn't a change of mine.
  const [typed, type] = useKept<string | null>("memberName", null);
  const [picked, pick] = useKept<CrewRole | null>("memberRole", null);
  const [address, setAddress] = useKept<string | null>("memberEmail", null);
  const [name, role] = [typed ?? was.name, picked ?? was.role];
  const invited = person.state === "pending";
  const renamed = name.trim() !== was.name;
  const moved = role !== was.role;
  const readdressed = invited && address !== null && address.trim().toLowerCase() !== was.email;
  const [asking, ask] = useState(false);
  const again = () => crewPeopleAgain(queries, crew.id);
  const save = useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: async ({ email, sends }: { email: string | null; /** The button said it would be emailed. */ sends: boolean }) => {
      if (renamed) {
        await client.people.rename.mutate({ personId: person.id, name: name.trim() });
        setSaved((s) => ({ ...s, name: name.trim() }));
      }
      if (moved) {
        await client.people.setRole.mutate({ personId: person.id, role });
        setSaved((s) => ({ ...s, role }));
      }
      if (email === null) return null;
      const { invite } = await client.people.correctEmail.mutate({ personId: person.id, email });
      setSaved((s) => ({ ...s, email: email.toLowerCase() }));
      if (invite === "queued" || !sends) return null;
      return invite ? INVITE_SEND_WORD[invite] : MEMBERS_WORD.savedNotSent;
    },
    onSettled: again,
    // Saved and not emailed, it stays and says why: their link is here.
    onSuccess: (notSent) => (notSent ? setAddress(null) : onClose()),
  });
  // The email goes last, so with the other two saved, it's what was refused.
  const here = useEmailHere(crew.id, address ?? was.email, { error: renamed || moved ? null : save.error as never, email: save.variables?.email ?? undefined }, null, !readdressed);
  const send = trpc.crewInvites.send.useMutation({ meta: { suppressErrorToast: true }, onSettled: again });
  const remove = useMutation({ meta: { suppressErrorToast: true }, onSettled: again, onSuccess: onClose, mutationFn: () => client.people.remove.mutate({ personId: person.id }) });
  const busy = save.isPending || remove.isPending || send.isPending;
  const changed = renamed || moved || readdressed;
  // It waits to hear whether the new address would be emailed, because the button says so.
  const ready = !!name.trim() && changed && (!readdressed || (here.good && !here.checking));
  const sends = readdressed && !!here.says?.sends;
  const put = () => ready && !busy && !asking && save.mutate({ email: readdressed ? here.email : null, sends });
  const left = [renamed && "name" as const, moved && "role" as const, readdressed && "email" as const].filter((w) => w !== false);
  const done = (["name", "role", "email"] as const).filter((w) => saved[w] !== undefined && !left.includes(w));
  const state = inviteState(person);
  /** Not on its way, and not turned down. */
  const canSend = invited && !readdressed && !person.declinedAt && person.sendState !== "sending";
  const answer = send.data?.[0]?.result;
  const failed = person.sendState === "failed";
  const answerSays = answer === "queued" ? MEMBERS_WORD.next(true) : answer === "sent_today" && failed ? TRIED_TODAY_WORD : answer && INVITE_SEND_WORD[answer];
  const sendSays = readdressed ? null : save.data ?? answerSays;
  return (
    <BottomSheet
      title={person.name} stays={changed}
      head={<Head person={person} line={invited ? state.head : line} />}
      onClose={onClose}
      action={asking ? null : (
        <>
          <ActionPair action={sends ? MEMBERS_WORD.saveSend : MEMBERS_WORD.save} off={!ready} busy={busy} onAction={put} onCancel={onClose} />
          <TextButton danger className={UNDER_SAVE} disabled={busy} onClick={() => ask(true)}>{MEMBERS_WORD.removeFrom}</TextButton>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        <NameHere name={name} onName={(n) => type(n === was.name ? null : n)} onEnter={put} />
        {invited && (
          <div className="flex flex-col gap-1.5">
            <SectionLabel>{MEMBERS_WORD.email}</SectionLabel>
            <EmailField
              aria-label={MEMBERS_WORD.email} value={address ?? was.email} onChange={(e) => setAddress(e.target.value === was.email ? null : e.target.value)} onKeyDown={(e) => e.key === "Enter" && put()}
              bad={here.bad} says={here.says} failed={!readdressed && failed}
              action={canSend && <Button kind="outline" disabled={busy} onClick={() => send.mutate({ crewId: crew.id, personIds: [person.id] })}>{person.invited_at || failed ? MEMBERS_WORD.sendAgain : MEMBERS_WORD.sendInvite}</Button>}
              note={sendSays ? <p role="status" className="type-sub text-quiet">{sendSays}</p> : undefined}
            />
            {!readdressed && <Problem error={send.error} />}
            {!readdressed && <TheirLink person={person} />}
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <SectionLabel>{MEMBERS_WORD.role}</SectionLabel>
          <div role="radiogroup" aria-label={MEMBERS_WORD.role} className="flex gap-2">
            {[...CREW_ROLES].sort((a) => (a === "member" ? -1 : 1)).map((r) => <Choice key={r} label={MEMBERS_WORD.roles[r]} on={r === role} onPick={() => pick(r === was.role ? null : r)} />)}
          </div>
          <p className="type-sub text-quiet">{MEMBERS_WORD.roleLine[role]}{role === "admin" && invited && ` ${MEMBERS_WORD.roleLine.adminLater}`}</p>
        </div>
        {asking && (
          <ConfirmCard
            question={MEMBERS_WORD.removeAsk(person.name, crew.name)} line={invited ? MEMBERS_WORD.removeInvitedLine : MEMBERS_WORD.removeLine(person.name, crew.name)} action={MEMBERS_WORD.remove}
            problem={problemOf(remove.error, MEMBERS_WORD.notRemoved)} busy={busy} onConfirm={() => remove.mutate()} onCancel={() => ask(false)}
          />
        )}
        {!asking && (save.error && done.length > 0 && left.length > 0 ? <p role="alert" className="type-sub text-danger-text">{MEMBERS_WORD.partSaved(done, left)}</p> : <Problem error={here.bad ? null : save.error} />)}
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
