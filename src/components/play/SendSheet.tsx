"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActionPair } from "@/components/parts/ActionPair";
import { Avatar } from "@/components/parts/Avatar";
import { ChoiceRow } from "@/components/parts/ChoiceRow";
import { MemberList, MemberRow } from "@/components/parts/MemberRow";
import { BottomSheet } from "@/components/parts/Overlay";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { Problem } from "@/components/parts/SignedOutCard";
import { useKept } from "@/hooks/useKept";
import { crewPeopleAgain } from "@/lib/crewChange";
import { showToast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import { CREWS_WORD, dayWords, INVITE_SEND_WORD, MEMBERS_WORD } from "@/lib/vocabulary";
import { Failed } from "./Failed";

/** Emails the people nobody has emailed yet or, with `follow`, those who were and haven't joined. Everyone is ticked to begin with. */
export function SendSheet({ crewId, follow, onClose }: { crewId: string; follow: boolean; onClose: () => void }) {
  const queries = useQueryClient();
  // Read once, so nobody appears ticked while it's open.
  const list = trpc.people.toEmail.useQuery({ crewId, follow }, { staleTime: Infinity, gcTime: 0 });
  const [note, setNote] = useKept("followNote", "");
  const [without, leaveOut] = useState<string[]>([]);
  const people = list.data ?? [];
  const picked = people.filter((p) => !without.includes(p.id));
  const send = trpc.crewInvites.send.useMutation({
    meta: { suppressErrorToast: true },
    onSettled: () => crewPeopleAgain(queries, crewId),
    onSuccess: (answers) => {
      // With some left behind, the sheet stays and says who and why.
      if (answers.some((a) => a.result !== "queued")) return;
      showToast(MEMBERS_WORD.onTheirWay(answers.length), "info");
      onClose();
    },
  });
  const title = follow ? MEMBERS_WORD.followUp : MEMBERS_WORD.sendInvites;
  if (send.data) {
    const went = send.data.filter((a) => a.result === "queued").length;
    return (
      <BottomSheet title={title} onClose={onClose}>
        <p role="status" className="type-body">{[went > 0 && MEMBERS_WORD.onTheirWay(went), MEMBERS_WORD.notEmailed(send.data.length - went)].filter(Boolean).join(" ")}</p>
        <MemberList>
          {send.data.filter((a) => a.result !== "queued").map((a) => (
            <li key={a.personId}><MemberRow face={{ id: a.personId, name: people.find((p) => p.id === a.personId)?.name ?? "" }} line={INVITE_SEND_WORD[a.result]} /></li>
          ))}
        </MemberList>
      </BottomSheet>
    );
  }
  return (
    <BottomSheet
      title={title} stays={!!note.trim()} onClose={onClose}
      action={<ActionPair action={MEMBERS_WORD.sendToMany(picked.length)} off={!picked.length} busy={send.isPending} onAction={() => send.mutate({ crewId, personIds: picked.map((p) => p.id), note: note.trim() || null })} onCancel={onClose} />}
    >
      {follow && (
        <textarea
          aria-label={MEMBERS_WORD.note} placeholder={MEMBERS_WORD.note} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
          className="w-full shrink-0 resize-none rounded-xl border-[1.5px] border-line bg-card px-3.5 py-3 type-input outline-none placeholder:text-faint focus:border-pen-text"
        />
      )}
      {list.error && <Failed onRetry={() => void list.refetch()} />}
      {list.isPending && <p className="type-sub text-quiet">{CREWS_WORD.loading}</p>}
      {list.data && !people.length && <p className="type-sub text-quiet">{MEMBERS_WORD.nobodyToEmail}</p>}
      {people.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <SectionLabel>{MEMBERS_WORD.to(picked.length, people.length)}</SectionLabel>
          <div role="group" aria-label={MEMBERS_WORD.to(picked.length, people.length)} className="flex flex-col gap-2">
            {people.map((p) => (
              <ChoiceRow
                key={p.id} many title={p.name} sub={p.invitedAt ? MEMBERS_WORD.invitedOn(dayWords(new Date(p.invitedAt))) : p.email} on={!without.includes(p.id)} lead={<Avatar name={p.name} />}
                onPick={() => leaveOut(without.includes(p.id) ? without.filter((id) => id !== p.id) : [...without, p.id])}
              />
            ))}
          </div>
        </section>
      )}
      <Problem error={send.error} />
    </BottomSheet>
  );
}
