"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Avatar } from "@/components/parts/Avatar";
import { Button, TextButton } from "@/components/parts/Button";
import { ChoiceRow } from "@/components/parts/ChoiceRow";
import { TextField } from "@/components/parts/TextField";
import { CREWS, gamePath, HOME } from "@/components/play/paths";
import { heldFreeSheet, keepFreeSheet, useFreeSheet } from "@/hooks/useFreeSheet";
import { useAuthUser } from "@/lib/auth-context";
import type { FreeAnswer, FreeSheet } from "@/lib/freeSheet";
import { FREE_SHEET } from "@/lib/sheets/library";
import { isTerminalRefusal } from "@/lib/terminalRefusal";
import { showToast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import { SHEET_WORD, WELCOME_WORD } from "@/lib/vocabulary";
import { markUnnamed, saveLater } from "@/lib/welcome";
import { DeleteSheetAsk } from "./DeleteSheetAsk";
import { Problem, SignedOutScreen, StepTitle } from "./SignedOutScreen";

/** Where every sign-in lands: the free sheet becomes a game, and a new account gets its name. With neither to do it goes straight on. */
export function WelcomeScreen({ next }: { next: string | null }) {
  const user = useAuthUser();
  const router = useRouter();
  const sheet = useFreeSheet();
  const me = trpc.users.getMe.useQuery(undefined, { enabled: !!user, staleTime: 0 });
  /** On the way out: what is shown stays until the next page is there. */
  const [leaving, setLeaving] = useState(false);
  const go = (to: string) => {
    setLeaving(true);
    router.replace(to);
  };
  const named = me.data?.named;
  const utils = trpc.useUtils();
  /** Someone new who has invites waiting goes to them, whatever else they came with. An answer that fails doesn't hold them up. */
  const arrive = async (to: string) => {
    setLeaving(true);
    const invited = !next && !named && (await utils.crewInvites.waiting.fetch().catch(() => [])).length > 0;
    router.replace(invited ? CREWS : to);
  };
  useEffect(() => {
    if (named !== undefined) markUnnamed(!named);
  }, [named]);
  const done = !leaving && sheet === null && named === true;
  useEffect(() => {
    if (done) router.replace(next ?? HOME);
  }, [done, next, router]);

  if (me.error && !me.data) {
    return (
      <SignedOutScreen title={WELCOME_WORD.title}>
        <Problem>{SHEET_WORD.notLoaded}</Problem>
        <Button kind="outline" size="full" onClick={() => void me.refetch()}>{SHEET_WORD.tryAgain}</Button>
      </SignedOutScreen>
    );
  }
  if (sheet === undefined || named === undefined || done || leaving) return <SignedOutScreen title={sheet ? sheet.title || FREE_SHEET.name : WELCOME_WORD.title} />;
  return sheet ? <SaveSheet sheet={sheet} named={named} next={next} onSaved={arrive} onLater={() => go(HOME)} /> : <NewName onDone={() => void arrive(next ?? HOME)} />;
}

function SaveSheet({ sheet, named, next, onSaved, onLater }: { sheet: FreeSheet; named: boolean; /** Where they were going, such as a crew they just joined. The game is in Your games. */ next: string | null; onSaved: (to: string) => Promise<void>; onLater: () => void }) {
  const utils = trpc.useUtils();
  const [me, pick] = useState<string | null | undefined>(sheet.answer?.me);
  const [naming, setNaming] = useState(false);
  const [asking, ask] = useState(false);
  const save = trpc.play.saveFreeSheet.useMutation({
    meta: { suppressErrorToast: true },
    // Only now does the phone let go of it.
    onSuccess: ({ id }) => {
      showToast(WELCOME_WORD.saved, "info");
      markUnnamed(false);
      void onSaved(next ?? gamePath(id));
      keepFreeSheet(null);
      void utils.users.getMe.invalidate();
    },
  });
  const send = (answer: FreeAnswer) => {
    const { title, ...held } = heldFreeSheet() ?? sheet;
    // Kept before it's sent, so a reply that never comes is asked for again with the same answer.
    keepFreeSheet({ ...held, title, answer });
    save.mutate({ gameId: held.gameId, players: held.players, scores: held.scores, title: title || null, ...answer });
  };
  // It was sent, and nobody heard back.
  const again = useRef(sheet.answer);
  useEffect(() => {
    const answer = again.current;
    again.current = undefined;
    if (answer) send(answer);
  });

  const refused = save.error && isTerminalRefusal(save.error);
  const busy = save.isPending || save.isSuccess;
  const problem = refused ? WELCOME_WORD.refused : save.error ? WELCOME_WORD.failed : null;
  const wayOut = save.error && (
    <div className="flex justify-center">
      {refused
        ? <TextButton quiet onClick={() => keepFreeSheet(null)}>{WELCOME_WORD.remove}</TextButton>
        : <TextButton quiet onClick={() => { saveLater(); onLater(); }}>{WELCOME_WORD.notNow}</TextButton>}
    </div>
  );
  const title = sheet.title || FREE_SHEET.name;
  const button = save.error ? SHEET_WORD.tryAgain : WELCOME_WORD.save;

  if (naming) {
    return (
      <SignedOutScreen title={title} onBack={busy ? undefined : () => setNaming(false)}>
        <NameForm button={button} busy={busy} problem={problem} start={sheet.answer?.myName} onName={(myName) => send({ me: null, myName })} />
        {wayOut}
      </SignedOutScreen>
    );
  }
  return (
    <SignedOutScreen title={title}>
      <StepTitle>{WELCOME_WORD.which}</StepTitle>
      <div role="radiogroup" aria-label={WELCOME_WORD.which} className="flex flex-col gap-2">
        {sheet.players.map((p) => <ChoiceRow key={p.id} tall title={p.name} lead={<Avatar name={p.name} />} on={me === p.id} onPick={() => !busy && pick(p.id)} />)}
        <ChoiceRow title={WELCOME_WORD.notPlaying} on={me === null} onPick={() => !busy && pick(null)} />
      </div>
      <Problem>{problem}</Problem>
      <div className="flex-1" />
      <Button size="full" className="w-full" disabled={me === undefined || busy} onClick={() => (me === null && !named ? setNaming(true) : send({ me: me ?? null }))}>{button}</Button>
      {wayOut || <div className="flex justify-center"><TextButton quiet disabled={busy} onClick={() => ask(true)}>{WELCOME_WORD.dontSave}</TextButton></div>}
      {/* With the sheet gone, WelcomeScreen goes on: to the name of a new account, or out. */}
      {asking && <DeleteSheetAsk title={WELCOME_WORD.dontSaveAsk} action={WELCOME_WORD.dontSave} onYes={() => keepFreeSheet(null)} onClose={() => ask(false)} />}
    </SignedOutScreen>
  );
}

function NewName({ onDone }: { onDone: () => void }) {
  const utils = trpc.useUtils();
  const save = trpc.users.updateMe.useMutation({
    meta: { suppressErrorToast: true },
    onSuccess: () => {
      markUnnamed(false);
      void utils.users.getMe.invalidate();
      onDone();
    },
  });
  return (
    <SignedOutScreen title={WELCOME_WORD.title}>
      <NameForm button={WELCOME_WORD.goOn} busy={save.isPending || save.isSuccess} problem={save.error && SHEET_WORD.notSaved} onName={(name) => save.mutate({ name })} />
    </SignedOutScreen>
  );
}

const LONGEST = 80;
function NameForm({ button, busy, problem, start = "", onName }: { button: string; busy: boolean; problem: string | null; start?: string; onName: (name: string) => void }) {
  const [name, setName] = useState(start);
  const typed = name.trim();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (typed && !busy) onName(typed);
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <StepTitle line={WELCOME_WORD.nameLine}>{WELCOME_WORD.name}</StepTitle>
      <TextField autoFocus aria-label={WELCOME_WORD.name} maxLength={LONGEST} autoComplete="name" autoCapitalize="words" enterKeyHint="done" value={name} onChange={(e) => setName(e.target.value)} />
      <Problem>{problem}</Problem>
      <Button type="submit" size="full" disabled={!typed || busy}>{button}</Button>
    </form>
  );
}
