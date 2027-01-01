import { Check } from "lucide-react";
import type { ComponentProps } from "react";
import { NEW_CREW_WORD } from "@/lib/vocabulary";
import { TextField } from "./TextField";

/** `ds.email_field`: an email being typed, and what is known about it. `bad`: why it can't be this one. `says`: whether it has an account. */
export function EmailField({ bad, says, ...rest }: ComponentProps<"input"> & { bad?: string | null; says?: "account" | "none" | null }) {
  return (
    <>
      <TextField
        type="email" inputMode="email" maxLength={320} autoComplete="off" autoCapitalize="none" enterKeyHint="done" {...rest}
        className={bad ? "border-danger-line!" : says === "account" ? "border-pen-text!" : says === "none" ? "border-waiting-line!" : ""}
      />
      <p role="status" className={`flex min-h-[18px] items-center gap-1.5 type-sub ${bad ? "text-danger-text" : says === "none" ? "text-waiting-text" : "text-pen-text"}`}>
        {bad ?? (says && <>{says === "account" && <Check aria-hidden="true" size={14} strokeWidth={3} className="shrink-0" />}{NEW_CREW_WORD.check[says]}</>)}
      </p>
    </>
  );
}
