import { Check } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { NEW_CREW_WORD } from "@/lib/vocabulary";
import { TextField } from "./TextField";

/**
 * `ds.email_field`: an email being typed, and what is known about it. `bad`: why it can't be this one. `says`: whether it has an account.
 * `note`: a line that shares the space under it, and isn't there while there's something to say about the email. Passing one, even
 * an empty one, keeps two lines of room, so nothing moves when either comes or goes.
 */
export function EmailField({ bad, says, note, ...rest }: ComponentProps<"input"> & { bad?: string | null; says?: "account" | "none" | null; note?: ReactNode }) {
  const status = (
    <p role="status" className={`flex min-h-[18px] items-center gap-1.5 type-sub ${bad ? "text-danger-text" : says === "none" ? "text-waiting-text" : "text-pen-text"}`}>
      {bad ?? (says && <>{says === "account" && <Check aria-hidden="true" size={14} strokeWidth={3} className="shrink-0" />}{NEW_CREW_WORD.check[says]}</>)}
    </p>
  );
  return (
    <>
      <TextField
        type="email" inputMode="email" maxLength={320} autoComplete="off" autoCapitalize="none" enterKeyHint="done" {...rest}
        className={bad ? "border-danger-line!" : says === "account" ? "border-pen-text!" : says === "none" ? "border-waiting-line!" : ""}
      />
      {note === undefined ? status : <div className="grid min-h-9 items-center *:[grid-area:1/1]">{status}{note}</div>}
    </>
  );
}
