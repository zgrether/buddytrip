"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { Button, TextButton } from "@/components/parts/Button";
import { CODE_LENGTH, CodeField } from "@/components/parts/CodeField";
import { GoogleButton } from "@/components/parts/GoogleButton";
import { TextField } from "@/components/parts/TextField";
import { HOME } from "@/components/play/paths";
import { useFreeSheet } from "@/hooks/useFreeSheet";
import { closeOverlay, stepOverlay, useOverlay } from "@/hooks/useOverlay";
import { authCallbackUrl } from "@/lib/authRedirect";
import { keepPendingCode, readPendingCode } from "@/lib/pendingCode";
import { signInProblem, type SignInProblem } from "@/lib/signInProblem";
import { createClient } from "@/lib/supabase";
import { SIGN_IN_PROBLEM, SIGN_IN_WORD, waitWords } from "@/lib/vocabulary";
import { welcomePath } from "@/lib/welcome";
import { SHEET } from "./paths";
import { Problem, SignedOutScreen, StepTitle } from "./SignedOutScreen";

/** Nothing changes it but this page. */
const never = () => () => {};

/** What an invite link knows, worked out on the server and never taken from the address. */
export interface InvitedTo {
  to: string;
  by: string | null;
  email: string | null;
}

/** The steps after the first, after the # so that back goes a step at a time. */
const STEPS = ["code", "password", "create", "forgot"] as const;
type Step = (typeof STEPS)[number];

const words = (p: SignInProblem | null) => p && (typeof p === "string" ? SIGN_IN_PROBLEM[p] : waitWords(p.waitSeconds));

/** /login: sign up or sign in. An email gets a code, typed here, because a link could open another browser, where the free sheet isn't. */
export function LoginScreen({ next, invited, problem: cameWith }: { next: string | null; invited: InvitedTo | null; problem: "google" | "closed" | null }) {
  const router = useRouter();
  const sheet = useFreeSheet();
  const { open } = useOverlay();
  // Loaded again while they were reading the email: the address it went to, and the boxes, are still here.
  const pending = useSyncExternalStore(never, () => readPendingCode()?.email ?? null, () => null);
  const [entered, setEmail] = useState<string | null>(null);
  const email = entered ?? pending ?? invited?.email ?? "";
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  /** False on the code step when the email limit was hit before any code went out. */
  const [sentNow, setSent] = useState<boolean | null>(null);
  const sent = sentNow ?? !!pending;
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<SignInProblem | null>(cameWith);
  const [busy, setBusy] = useState(false);

  // What was said on one step isn't about the next.
  useEffect(() => {
    const quiet = () => {
      setProblem(null);
      setNote(null);
    };
    window.addEventListener("popstate", quiet);
    return () => window.removeEventListener("popstate", quiet);
  }, []);

  const asked = STEPS.find((s) => s === open) ?? null;
  // Come to by its address, with no email to have sent one to.
  const step: Step | null = asked === "code" && !sent && problem !== "noMoreCodes" ? null : asked;
  const to = (s: Step) => {
    setProblem(null);
    setNote(null);
    stepOverlay(s);
  };
  const auth = createClient().auth;
  const typed = email.trim();

  /** One request at a time. False when it didn't work, and then the page says why. */
  async function ask(request: () => Promise<{ error: unknown }>): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    setNote(null);
    const { error } = await request().catch((error: unknown) => ({ error }));
    if (error) {
      setProblem(signInProblem(error));
      setBusy(false);
    }
    return !error;
  }
  /** It stays busy until the next page is there. */
  const signedIn = () => {
    keepPendingCode(null);
    router.replace(welcomePath(next));
    router.refresh();
  };
  const codeSent = () => {
    keepPendingCode(typed);
    setSent(true);
    setCode("");
    setBusy(false);
  };

  async function sendCode() {
    setBusy(true);
    setProblem(null);
    setNote(null);
    const { error } = await auth.signInWithOtp({ email: typed }).catch((error: unknown) => ({ error }));
    if (!error) {
      codeSent();
      if (step === "code") setNote(SIGN_IN_WORD.newCodeSent);
      else stepOverlay("code");
      return;
    }
    const why = signInProblem(error);
    setBusy(false);
    // The code step says so, with the other two ways in (Zach, 28 Dec).
    if (why === "noMoreCodes" && step !== "code") {
      setSent(false);
      stepOverlay("code");
    }
    setProblem(why);
  }
  async function typeCode(digits: string) {
    setCode(digits);
    if (digits.length < CODE_LENGTH || busy) return;
    if (await ask(() => auth.verifyOtp({ email: typed, token: digits, type: "email" }))) signedIn();
    else setCode("");
  }
  async function withPassword() {
    if (await ask(() => auth.signInWithPassword({ email: typed, password }))) signedIn();
  }
  async function create() {
    let session = false;
    const made = await ask(async () => {
      const { data, error } = await auth.signUp({ email: typed, password });
      session = !!data.session;
      // Supabase answers this way for an address that has an account, and sends nothing.
      return { error: error ?? (data.user?.identities?.length === 0 ? { code: "user_already_exists" } : null) };
    });
    if (!made) return;
    if (session) return signedIn();
    codeSent();
    stepOverlay("code");
  }
  async function sendLink() {
    if (!(await ask(() => auth.resetPasswordForEmail(typed, { redirectTo: `${window.location.origin}/auth/reset-password` })))) return;
    setBusy(false);
    setNote(SIGN_IN_WORD.linkSent(typed));
  }
  const google = async () => {
    if (await ask(() => auth.signInWithOAuth({ provider: "google", options: { redirectTo: authCallbackUrl(window.location.origin, welcomePath(next)) } }))) {
      // Off to Google. Coming back with the browser's own button can show this same page, still waiting.
      window.addEventListener("pageshow", () => setBusy(false), { once: true });
    }
  };

  const emailField = (
    <Labeled label={SIGN_IN_WORD.email}>
      <TextField type="email" required autoComplete="email" inputMode="email" placeholder={SIGN_IN_WORD.emailExample} value={email} onChange={(e) => setEmail(e.target.value)} />
    </Labeled>
  );
  const passwordField = (kind: "current-password" | "new-password") => (
    <Labeled label={SIGN_IN_WORD.password}>
      <TextField type="password" required minLength={kind === "new-password" ? 6 : undefined} autoComplete={kind} value={password} onChange={(e) => setPassword(e.target.value)} />
    </Labeled>
  );
  const said = <Problem>{words(problem)}</Problem>;
  const frame = (children: ReactNode) => (
    <SignedOutScreen title={SIGN_IN_WORD.title} {...(step ? { onBack: closeStep } : { back: sheet ? SHEET : HOME })}>
      {children}
    </SignedOutScreen>
  );

  if (step === "code") {
    return frame(
      <>
        <StepTitle line={sent && SIGN_IN_WORD.codeSent(typed)}>{sent ? SIGN_IN_WORD.checkEmail : SIGN_IN_WORD.noCodes}</StepTitle>
        {sent && <CodeField label={SIGN_IN_WORD.code} value={code} onChange={(d) => void typeCode(d)} busy={busy} invalid={problem === "wrongCode"} />}
        {said}
        {note && <p role="status" className="type-body text-quiet">{note}</p>}
        {problem === "noMoreCodes" && (
          <>
            <GoogleButton disabled={busy} onClick={() => void google()} />
            <Button kind="outline" size="full" disabled={busy} onClick={() => to("password")}>{SIGN_IN_WORD.usePassword}</Button>
          </>
        )}
        <TextButton disabled={busy} onClick={() => void sendCode()}>{SIGN_IN_WORD.newCode}</TextButton>
      </>,
    );
  }
  if (step === "password" || step === "create") {
    const creating = step === "create";
    return frame(
      <Form onSubmit={creating ? create : withPassword} busy={busy}>
        <StepTitle line={creating && SIGN_IN_WORD.createLine}>{creating ? SIGN_IN_WORD.createAccount : SIGN_IN_WORD.signIn}</StepTitle>
        {emailField}
        {passwordField(creating ? "new-password" : "current-password")}
        {said}
        <Button type="submit" size="full" disabled={busy}>{creating ? SIGN_IN_WORD.createAccount : SIGN_IN_WORD.signIn}</Button>
        <div className="flex flex-col items-center">
          <TextButton disabled={busy} onClick={() => to(creating ? "password" : "create")}>{creating ? SIGN_IN_WORD.haveAccount : SIGN_IN_WORD.createAccount}</TextButton>
          {!creating && <TextButton disabled={busy} onClick={() => to("forgot")}>{SIGN_IN_WORD.forgot}</TextButton>}
          {(problem === "hasAccount" || problem === "notConfirmed") && <TextButton disabled={busy} onClick={() => void sendCode()}>{SIGN_IN_WORD.useCode}</TextButton>}
        </div>
      </Form>,
    );
  }
  if (step === "forgot") {
    return frame(
      <Form onSubmit={sendLink} busy={busy}>
        <StepTitle line={note ?? SIGN_IN_WORD.forgotLine}>{note ? SIGN_IN_WORD.checkEmail : SIGN_IN_WORD.forgotTitle}</StepTitle>
        {!note && <>{emailField}{said}<Button type="submit" size="full" disabled={busy}>{SIGN_IN_WORD.sendLink}</Button></>}
      </Form>,
    );
  }
  return frame(
    <>
      {sheet
        ? <StepTitle line={SIGN_IN_WORD.saveLine}>{SIGN_IN_WORD.save}</StepTitle>
        : invited
          ? <StepTitle>{SIGN_IN_WORD.invited(invited.by, invited.to)}</StepTitle>
          : <div className="hidden lg:block"><StepTitle>{SIGN_IN_WORD.title}</StepTitle></div>}
      <GoogleButton disabled={busy} onClick={() => void google()} />
      <div className="flex items-center gap-3 type-sub text-quiet before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">{SIGN_IN_WORD.or}</div>
      <Form onSubmit={sendCode} busy={busy}>
        {emailField}
        {said}
        <Button type="submit" size="full" disabled={busy}>{SIGN_IN_WORD.emailCode}</Button>
      </Form>
      <TextButton disabled={busy} onClick={() => to("password")}>{SIGN_IN_WORD.usePassword}</TextButton>
    </>,
  );
}

/** Back to the step before, and at the first of them to the page itself. */
function closeStep() {
  if ((window.history.state as { over?: number } | null)?.over) window.history.back();
  else closeOverlay();
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex flex-col gap-1.5 type-body-strong">{label}{children}</label>;
}

function Form({ onSubmit, busy, children }: { onSubmit: () => Promise<void>; busy: boolean; children: ReactNode }) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy) void onSubmit();
  };
  return <form onSubmit={submit} className="flex flex-col gap-4">{children}</form>;
}
