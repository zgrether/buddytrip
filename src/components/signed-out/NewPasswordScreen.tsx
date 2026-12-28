"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, buttonLook } from "@/components/parts/Button";
import { TextField } from "@/components/parts/TextField";
import { signInProblem, type SignInProblem } from "@/lib/signInProblem";
import { createClient } from "@/lib/supabase";
import { PASSWORD_LENGTH, SIGN_IN_PROBLEM, SIGN_IN_WORD } from "@/lib/vocabulary";
import { WELCOME } from "@/lib/welcome";
import { LOGIN } from "./paths";
import { Problem, SignedOutScreen, StepTitle } from "./SignedOutScreen";

/** /auth/reset-password, where the link in the email lands, signed in by it. */
export function NewPasswordScreen() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<SignInProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const { error } = await createClient().auth.updateUser({ password }).catch((error: unknown) => ({ error }));
    if (!error) {
      router.replace(WELCOME);
      return router.refresh();
    }
    setProblem(signInProblem(error));
    setBusy(false);
  };
  return (
    <SignedOutScreen title={SIGN_IN_WORD.forgotTitle}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <StepTitle line={SIGN_IN_WORD.newPasswordLine}>{SIGN_IN_WORD.newPassword}</StepTitle>
        <TextField type="password" required minLength={PASSWORD_LENGTH} autoFocus aria-label={SIGN_IN_WORD.newPassword} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Problem>{typeof problem === "string" && SIGN_IN_PROBLEM[problem]}</Problem>
        {problem === "linkExpired"
          ? <Link href={`${LOGIN}#forgot`} className={buttonLook("settle", "full")}>{SIGN_IN_WORD.sendLink}</Link>
          : <Button type="submit" size="full" disabled={busy}>{SIGN_IN_WORD.savePassword}</Button>}
      </form>
    </SignedOutScreen>
  );
}
