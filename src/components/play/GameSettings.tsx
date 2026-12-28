"use client";

import { useMutation } from "@tanstack/react-query";
import { CircleCheckBig, PencilLine, RotateCcw, ScrollText, Trash2, Trophy, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/parts/Button";
import { Choice } from "@/components/parts/Choice";
import { ConfirmCard } from "@/components/parts/ConfirmCard";
import { NameInPlace } from "@/components/parts/NameInPlace";
import type { PickableFace } from "@/components/parts/PersonFace";
import { PlayerRows } from "@/components/parts/PlayerRows";
import { SettingsRow, SettingsZone } from "@/components/parts/SettingsRow";
import { useOverlay } from "@/hooks/useOverlay";
import type { GamePlayer } from "@/lib/playedGame";
import { titleOf } from "@/lib/gameArt";
import { isStrokePlay } from "@/lib/golf";
import { deleteGame, seatsOf } from "@/lib/playSetup";
import { rulesOf, sheetById } from "@/lib/sheets/library";
import { unitName } from "@/lib/sheets/result";
import { trpc } from "@/lib/trpc-client";
import { FINISH_REFUSAL_WORD, FINISHED_WORD, GEAR_WORD, START_WORD, unsavedWords, winWords } from "@/lib/vocabulary";
import { AddPlayer } from "./AddPlayer";
import { useThisGame } from "./GameProvider";
import { gamePath, HOME } from "./paths";
import { PlayerSheet } from "./PlayerSheet";
import { Screen } from "./Screen";
import { SpecialRules } from "./SpecialRules";
import { useFinish } from "./useFinish";

const RULES = "rules";
const ADD = "add";
const PLAYER = "player:";

export const faceOf = (p: GamePlayer): PickableFace => ({ id: p.id, name: p.name, mark: p.mark, photo: p.avatarUrl });

/** Behind the gear, at /game/[gameId]/settings. It saves as you go. */
export function GameSettings() {
  const { game, title, manage, locked, correcting, reopen, reopening } = useThisGame();
  const router = useRouter();
  const back = gamePath(game.id);
  // Someone who doesn't run the game has no gear.
  useEffect(() => {
    if (!manage) router.replace(back);
  }, [manage, router, back]);
  return (
    <Screen title={title} back={back} crew={game.crew?.color} right={<span className="pr-3 type-chip text-band-quiet">{GEAR_WORD.settings}</span>}>
      {manage && (
        <div className="mx-auto flex w-full max-w-[560px] flex-col gap-2 px-3 pt-3.5 pb-[max(24px,env(safe-area-inset-bottom))]">
          {!locked && !correcting && <Playing />}
          {locked && !isStrokePlay(game) && <SettingsRow icon={PencilLine} title={FINISHED_WORD.correct} disabled={reopening} onClick={() => void reopen().then(() => router.replace(back))} />}
          <Danger />
        </div>
      )}
    </Screen>
  );
}

function Playing() {
  const { game, saveSetup } = useThisGame();
  const router = useRouter();
  const { open, show, close } = useOverlay();
  const [shut, setShut] = useState<readonly string[]>([]);
  const toggle = (row: string) => setShut(shut.includes(row) ? shut.filter((r) => r !== row) : [...shut, row]);
  const finish = useFinish(() => router.replace(gamePath(game.id)));
  const sheet = sheetById(game.sheet);
  const rules = rulesOf(game.config);
  /** Golf's Finish, players and scoring rows come with its finished screen. */
  const golf = isStrokePlay(game);
  const player = open?.startsWith(PLAYER) && game.players.find((p) => p.id === open.slice(PLAYER.length));

  return (
    <>
      <div className="px-1 pt-1">
        <NameInPlace value={game.name ?? ""} fallback={titleOf({ ...game, name: null })} label={START_WORD.gameName} look="type-headline" onChange={(name) => saveSetup({ setup: { name: name || null }, shown: { name: name || null } })} />
      </div>
      {!golf && <SettingsRow
        icon={CircleCheckBig}
        tone="done"
        title={GEAR_WORD.finish}
        sub={finish.failed ? <span className="text-waiting-text">{unsavedWords(finish.failed)}</span> : finish.leaders.length ? winWords(finish.leaders.map((p) => unitName(game, p.unitId)), finish.leaders[0].total) : FINISH_REFUSAL_WORD.noScores}
        disabled={!finish.ready}
        onClick={finish.run}
      />}

      <SettingsZone label={GEAR_WORD.scoring} />
      {sheet?.mayChange.wins && (
        <SettingsRow icon={Trophy} title={GEAR_WORD.whoWins} sub={GEAR_WORD.wins[rules.wins]} open={!shut.includes("wins")} onClick={() => toggle("wins")}>
          <div role="radiogroup" aria-label={GEAR_WORD.whoWins} className="flex flex-wrap gap-1.5 px-3.5 py-3">
            {sheet.mayChange.wins.map((wins) => {
              const config = { ...game.config, rules: { ...rules, wins } };
              return <Choice key={wins} label={GEAR_WORD.wins[wins]} on={rules.wins === wins} onPick={() => rules.wins !== wins && saveSetup({ setup: { config }, shown: { config } })} />;
            })}
          </div>
        </SettingsRow>
      )}
      <SettingsRow
        icon={ScrollText}
        title={<>{GEAR_WORD.rules} <span className="type-input text-quiet">{GEAR_WORD.optional}</span></>}
        sub={<span className="line-clamp-1">{game.specialRules ?? GEAR_WORD.rulesHint}</span>}
        onClick={() => show(RULES)}
      />

      {!golf && (
        <>
          <SettingsZone label={GEAR_WORD.management} />
          <SettingsRow icon={Users} title={GEAR_WORD.players} sub={GEAR_WORD.playersHint} open={!shut.includes("players")} onClick={() => toggle("players")}>
            <PlayerRows
              players={game.players.map(faceOf)}
              onOpen={(id) => show(PLAYER + id)}
              onOrder={(ids) => {
                const players = ids.flatMap((id) => game.players.find((p) => p.id === id) ?? []);
                saveSetup({ setup: { players: seatsOf(players) }, shown: { players } });
              }}
            />
            <div className="flex flex-col p-3">
              <Button kind="add" size="full" onClick={() => show(ADD)}>+ {GEAR_WORD.addPlayer}</Button>
            </div>
          </SettingsRow>
        </>
      )}
      {open === RULES && <SpecialRules onClose={close} />}
      {open === ADD && <AddPlayer onClose={close} />}
      {player && <PlayerSheet key={player.id} player={player} onClose={close} />}
    </>
  );
}

function Danger() {
  const { game, reset, reload } = useThisGame();
  const router = useRouter();
  const { client } = trpc.useUtils();
  const [asking, ask] = useState<"reset" | "delete" | null>(null);
  const toSheet = () => router.replace(gamePath(game.id));
  const resetting = useMutation({ mutationFn: reset, onSuccess: () => reload().then(toSheet) });
  const deleting = useMutation({
    mutationFn: () => deleteGame({ delete: (i) => client.play.delete.mutate(i), get: (i) => client.play.get.query(i) }, game.id),
    onSuccess: () => router.replace(HOME),
  });
  return (
    <>
      <SettingsZone label={GEAR_WORD.danger} danger />
      <SettingsRow icon={RotateCcw} tone="waiting" title={GEAR_WORD.reset} sub={GEAR_WORD.resetHint} onClick={() => ask("reset")} />
      {asking === "reset" && <ConfirmCard question={GEAR_WORD.resetAsk} action={GEAR_WORD.resetDo} busy={resetting.isPending || resetting.isSuccess} onConfirm={() => resetting.mutate()} onCancel={() => ask(null)} />}
      <SettingsRow icon={Trash2} tone="danger" title={GEAR_WORD.delete} sub={GEAR_WORD.deleteHint} onClick={() => ask("delete")} />
      {asking === "delete" && <ConfirmCard question={GEAR_WORD.deleteAsk} line={GEAR_WORD.deleteLine} action={GEAR_WORD.deleteDo} busy={deleting.isPending || deleting.isSuccess} onConfirm={() => deleting.mutate()} onCancel={() => ask(null)} />}
    </>
  );
}
