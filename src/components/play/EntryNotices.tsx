import { NewerScore } from "@/components/parts/NewerScore";
import { scoreText } from "@/components/parts/scoreText";
import { StatusChip } from "@/components/parts/StatusChip";
import type { EntryValue } from "@/lib/entryOrder";
import type { Replaced } from "@/lib/entrySaver";
import { SHEET_WORD, unsavedWords } from "@/lib/vocabulary";

export interface EntryNoticesProps {
  /** Entries that aren't saved, by `cellKey`. */
  unsaved?: { status: Record<string, "saving" | "error">; refusals: Record<string, string> };
  onRetry?: () => void;
  /** This person's scores that arrived late and lost to someone else's newer ones. */
  newer?: { replaced: Replaced[]; answered: number; use: (key: string) => void; keep: (key: string) => void };
  /** One about the cell they're on waits until they move on. */
  tell: (replaced: Replaced) => boolean;
  /** Null: what's entered is who won, and not anyone's score. */
  nameOf: (unitId: string) => string | null;
  /** What was entered, in words. A score is its number. */
  textOf?: (value: EntryValue) => string;
  /** "Round 3", "Hole 7". */
  unitOf: (label: string) => string;
}

/** Under the scores and above the keypad: a newer score that replaced this person's, and scores that aren't saved. */
export function EntryNotices({ unsaved, onRetry, newer, tell, nameOf, textOf = (v) => scoreText(v as number), unitOf }: EntryNoticesProps) {
  const told = (newer?.replaced ?? []).filter(tell);
  const failed = Object.keys(unsaved?.status ?? {}).filter((k) => unsaved!.status[k] === "error");
  const refused = failed.map((k) => unsaved!.refusals[k]).find(Boolean);
  return (
    <>
      {newer && told[0] && (
        <NewerScore
          key={told[0].key}
          by={told[0].by}
          whose={nameOf(told[0].unitId)}
          unit={unitOf(told[0].label)}
          was={textOf(told[0].was)}
          now={told[0].now === null ? null : textOf(told[0].now)}
          place={newer.answered + 1}
          of={newer.answered + told.length}
          onUse={() => newer.use(told[0].key)}
          onKeep={() => newer.keep(told[0].key)}
        />
      )}
      {failed.length > 0 && (
        <div role="status" className="flex items-center justify-between gap-2 px-1">
          <StatusChip kind={refused ? "danger" : "waiting"}>{refused ?? unsavedWords(failed.length)}</StatusChip>
          {!refused && <button type="button" onClick={onRetry} className="min-h-11 cursor-pointer px-2 type-body-strong text-pen-text">{SHEET_WORD.tryAgain}</button>}
        </div>
      )}
    </>
  );
}
