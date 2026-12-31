"use client";

import { useKept } from "@/hooks/useKept";
import { PLAYERS_WORD } from "@/lib/vocabulary";
import { Button } from "./Button";
import { DialogCard } from "./Overlay";
import { SignedOutSlot } from "./SignedOutCard";
import { TextField } from "./TextField";

/** The longest name the server takes. */
const LONGEST = 80;

/** `ds.name_dialog`: one name, for this game only. */
export function NameDialog({ onAdd, onClose }: { onAdd: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useKept("newName", "");
  const typed = name.trim();
  return (
    <DialogCard title={PLAYERS_WORD.addAName} onClose={onClose}>
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed) onAdd(typed);
        }}
      >
        <TextField autoFocus aria-label={PLAYERS_WORD.name} placeholder={PLAYERS_WORD.name} maxLength={LONGEST} autoComplete="off" autoCapitalize="words" enterKeyHint="done" value={name} onChange={(e) => setName(e.target.value)} />
        <SignedOutSlot />
        <div className="grid grid-cols-2 gap-2.5">
          <Button kind="outline" size="full" onClick={onClose}>{PLAYERS_WORD.cancel}</Button>
          <Button type="submit" size="full" disabled={!typed}>{PLAYERS_WORD.add}</Button>
        </div>
      </form>
    </DialogCard>
  );
}
