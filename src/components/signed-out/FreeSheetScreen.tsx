"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, buttonLook } from "@/components/parts/Button";
import { DialogCard } from "@/components/parts/Overlay";
import { HOME } from "@/components/play/paths";
import { ScoreSheet } from "@/components/play/ScoreSheet";
import { Screen } from "@/components/play/Screen";
import { heldFreeSheet, keepFreeSheet, useFreeSheet } from "@/hooks/useFreeSheet";
import { useAuthUser } from "@/lib/auth-context";
import { freeGame, goOnWith, withFreeScore } from "@/lib/freeSheet";
import type { SheetCell } from "@/lib/sheets/cells";
import { FREE_SHEET } from "@/lib/sheets/library";
import { FREE_SHEET_WORD, GEAR_WORD } from "@/lib/vocabulary";
import { WELCOME } from "@/lib/welcome";
import { FREE_NAMES, LOGIN } from "./paths";

const everyone = () => true;
const enter = (cell: SheetCell, value: number | null) => {
  const sheet = heldFreeSheet();
  if (sheet) keepFreeSheet(withFreeScore(sheet, cell, value, new Date().toISOString()));
};

/** /sheet: the score sheet of someone signed out. The game is on this phone, so nothing here asks a server. */
export function FreeSheetScreen() {
  const sheet = useFreeSheet();
  const user = useAuthUser();
  const router = useRouter();
  const [asking, ask] = useState(false);
  const missing = sheet === null;
  useEffect(() => {
    if (user) router.replace(WELCOME);
    else if (missing) router.replace(`${HOME}#${FREE_NAMES}`);
  }, [user, missing, router]);
  const sent = !!sheet?.answer;
  useEffect(() => {
    const held = heldFreeSheet();
    if (sent && !user && held) keepFreeSheet(goOnWith(held, () => crypto.randomUUID()));
  }, [sent, user]);

  if (!sheet || sent || user) return <Screen title={sheet?.title || FREE_SHEET.name} />;
  return (
    <Screen
      title={sheet.title || FREE_SHEET.name}
      right={<Link href={LOGIN} className={`${buttonLook()} mr-2 shrink-0`}>{FREE_SHEET_WORD.signUp}</Link>}
    >
      <ScoreSheet
        key={sheet.gameId}
        game={freeGame(sheet)}
        mayScore={everyone}
        onEnter={enter}
        covered={asking}
        under={
          <div className="flex flex-wrap items-center justify-center gap-x-4 type-sub text-quiet">
            <p><Link href={LOGIN} className="inline-flex min-h-11 items-center type-chip text-pen-text">{FREE_SHEET_WORD.signUp}</Link> {FREE_SHEET_WORD.toSave}</p>
            <button type="button" onClick={() => ask(true)} className="min-h-11 cursor-pointer underline">{FREE_SHEET_WORD.startOver}</button>
          </div>
        }
      />
      {asking && (
        <DialogCard title={FREE_SHEET_WORD.startOverAsk} onClose={() => ask(false)}>
          <p className="type-body text-quiet">{FREE_SHEET_WORD.startOverLine}</p>
          <div className="grid grid-cols-2 gap-2.5">
            <Button kind="outline" size="full" onClick={() => ask(false)}>{GEAR_WORD.cancel}</Button>
            <Button kind="danger" size="full" className="whitespace-nowrap" onClick={() => keepFreeSheet(null)}>{FREE_SHEET_WORD.startOver}</Button>
          </div>
        </DialogCard>
      )}
    </Screen>
  );
}
