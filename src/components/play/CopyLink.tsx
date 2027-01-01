"use client";

import { Check } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { Button, TextButton } from "@/components/parts/Button";
import { problemOf } from "@/components/parts/SignedOutCard";
import { TextField } from "@/components/parts/TextField";
import { copySoon } from "@/lib/copySoon";
import { MEMBERS_WORD } from "@/lib/vocabulary";
import { invitePath } from "./paths";

/** Copies an invite's link, which is made when it's asked for. It says so on the button, and shows the link if the phone won't copy it. `words`: no button around it, at the right of a line. */
export function CopyLink({ label, token, kind = "outline", size, words = false }: { label: string; token: () => Promise<string>; words?: boolean } & Pick<ComponentProps<typeof Button>, "kind" | "size">) {
  const [did, say] = useState<{ copied?: boolean; shown?: string; error?: { message: string } } | "busy" | null>(null);
  const copy = async () => {
    say("busy");
    const link = token().then((t) => window.location.origin + invitePath(t));
    try {
      await copySoon(link);
      say({ copied: true });
    } catch {
      // No link, or it's only the copying that failed.
      await link.then((shown) => say({ shown }), (error) => say({ error }));
    }
  };
  const after = did === "busy" ? null : did;
  const problem = problemOf(after?.error, MEMBERS_WORD.noLink);
  const says = after?.copied ? MEMBERS_WORD.copied : label;
  const press = { disabled: did === "busy", onClick: () => void copy() };
  return (
    <>
      {words ? <TextButton className="-my-1 -mr-4 shrink-0" {...press}>{says}</TextButton> : (
        <Button kind={kind} size={size} {...press}>
          {after?.copied && <Check aria-hidden="true" size={14} strokeWidth={3} className={kind === "outline" ? "text-pen-text" : ""} />}
          {says}
        </Button>
      )}
      {/* Beside the button and not in it: a status inside leaves a button with no name to a screen reader. */}
      <span role="status" className="sr-only">{after?.copied && MEMBERS_WORD.copied}</span>
      {after?.shown && (
        <div className="flex w-full flex-col gap-1.5">
          <p role="alert" className="type-sub text-quiet">{MEMBERS_WORD.notCopied}</p>
          <TextField readOnly aria-label={label} value={after.shown} onFocus={(e) => e.target.select()} />
        </div>
      )}
      {problem && (typeof problem === "string" ? <p role="alert" className="w-full type-sub text-danger-text">{problem}</p> : problem)}
    </>
  );
}
