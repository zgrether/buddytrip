"use client";

import { HOME } from "@/components/play/paths";
import { useFreeSheet } from "@/hooks/useFreeSheet";
import { SIGN_IN_WORD } from "@/lib/vocabulary";
import { welcomePath } from "@/lib/welcome";
import { SHEET } from "./paths";
import { SignIn, type SignInProps } from "./SignIn";
import { SignedOutScreen, StepTitle } from "./SignedOutScreen";

/** /login. */
export function LoginScreen({ next, problem }: { next: string | null; problem: SignInProps["problem"] }) {
  const sheet = useFreeSheet();
  return (
    <SignIn
      problem={problem}
      to={welcomePath(next)}
      head={sheet && <StepTitle line={SIGN_IN_WORD.saveLine}>{SIGN_IN_WORD.save}</StepTitle>}
      frame={(step, onBack) => <SignedOutScreen title={SIGN_IN_WORD.title} {...(onBack ? { onBack } : { back: sheet ? SHEET : HOME })}>{step}</SignedOutScreen>}
    />
  );
}
