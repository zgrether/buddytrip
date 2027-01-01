import { Check } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { emailCheckWords, type EmailSays } from "@/lib/vocabulary";
import { TextField } from "./TextField";

/**
 * `ds.email_field`: an email being typed, and what is known about it. `bad`: why it can't be this one. `says`: whether it has an account, and whether
 * we would email it.
 * `failed`: an invite to it didn't go. `action`: a small button inside, at the right. `note`: a line that shares the space under it, and isn't there while there's something to say about the email. Passing one, even
 * an empty one, keeps two lines of room, so nothing moves when either comes or goes.
 */
export function EmailField({ bad, says, note, failed = false, action, ...rest }: ComponentProps<"input"> & { bad?: string | null; says?: EmailSays | null; failed?: boolean; action?: ReactNode; note?: ReactNode }) {
  const has = says?.has;
  const status = (
    <p role="status" className={`flex min-h-[18px] items-center gap-1.5 type-sub ${bad ? "text-danger-text" : has === "none" ? "text-waiting-text" : has === "account" ? "text-pen-text" : "text-quiet"}`}>
      {bad ?? (says && <>{has === "account" && <Check aria-hidden="true" size={14} strokeWidth={3} className="shrink-0" />}{emailCheckWords(says)}</>)}
    </p>
  );
  return (
    <>
      <div className="relative">
        <TextField
          type="email" inputMode="email" maxLength={320} autoComplete="off" autoCapitalize="none" enterKeyHint="done" {...rest}
          className={`${action ? "pr-30!" : ""} ${bad || failed ? "border-danger-line!" : has === "account" ? "border-pen-text!" : has === "none" ? "border-waiting-line!" : ""}`}
        />
        {action && <span className="absolute inset-y-0 right-2 flex items-center">{action}</span>}
      </div>
      {note === undefined ? status : <div className="grid min-h-9 items-center *:[grid-area:1/1]">{status}{note}</div>}
    </>
  );
}
