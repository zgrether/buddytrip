"use client";

import { useMutation } from "@tanstack/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { openOverlay, showOverlay } from "@/hooks/useOverlay";
import { useEntrySaver } from "@/hooks/useEntrySaver";
import { setupSaves, useLiveGame } from "@/hooks/useLive";
import { useAuthUser } from "@/lib/auth-context";
import { isUnauthorizedError } from "@/lib/authExpiry";
import { titleOf } from "@/lib/gameArt";
import type { EntryValue } from "@/lib/entryOrder";
import { dropUnsent, type EntryCell } from "@/lib/entrySaver";
import { gameLockState } from "@/lib/gameLifecycle";
import { LIVE_QUERY } from "@/lib/queryConfig";
import { putBack } from "@/lib/signedOut";
import { scoresFor } from "@/lib/playedGame";
import type { SheetCell } from "@/lib/sheets/cells";
import { labelOf } from "@/lib/sheets/result";
import { isTerminalRefusal } from "@/lib/terminalRefusal";
import { trpc } from "@/lib/trpc-client";
import type { AppRouter } from "@/server/router";
import { NO_ACCESS_WORD, SHEET_WORD } from "@/lib/vocabulary";
import { gameArrived, useArriving } from "./arriving";
import { isDeleted } from "./deletedGames";
import { PageFrame } from "./GameFrame";
import { makeCrewIn } from "./lastCrew";
import { settingsPath } from "./paths";
import { Screen } from "./Screen";

type Loaded = inferRouterOutputs<AppRouter>["play"]["get"];
export type Setup = inferRouterInputs<AppRouter>["play"]["saveSetup"]["setup"];
/** A change to a game's setup, and the game as it looks with it, so the screen doesn't wait for the server. */
export interface SetupChange {
  setup: Setup;
  shown: Partial<Loaded>;
  /** What can only be done once it's saved. */
  then?: () => void;
  /** What was typed for it, by `useKept`'s names. When the session had ended it's put back where it was typed (#1868). */
  kept?: Record<string, unknown>;
}

function useGame(accountId: string, data: Loaded) {
  const gameId = data.id;
  const utils = trpc.useUtils();
  const saver = useEntrySaver(accountId, gameId, data);
  const game = { ...data, ...saver.shown };
  const { isLocked: locked, isCorrecting: correcting } = gameLockState(game);
  const open = game.scoringEnabled && !locked;
  const groups = new Set(game.groups.map((g) => g.id));
  const mine = scoresFor(game, { manage: data.access === "manage", meId: data.meId });
  /** One box, whatever it holds: a score, who won a hole, or who won its skin. */
  const enterCell = (cell: Pick<EntryCell, "kind" | "unitId" | "label">, value: EntryValue | null) => saver.enter({ ...cell, ...(cell.kind === "score" && { owner: groups.has(cell.unitId) ? "group" : "player" }) }, value);
  const put = (change: (d: Loaded) => Loaded) => utils.play.get.setData({ gameId }, (d) => d && change(d));
  const reload = () => utils.play.get.invalidate({ gameId });

  // One at a time, each on the version the one before it made.
  const setup = useMutation({
    mutationKey: setupSaves(gameId),
    scope: { id: `setup ${gameId}` },
    mutationFn: (change: SetupChange & { from: string | null }) => utils.client.play.saveSetup.mutate({ gameId, version: utils.play.get.getData({ gameId })!.version, setup: change.setup }),
    onMutate: async ({ shown }) => {
      // A read already on its way would put back what this changes. The save's own message brings another.
      await utils.play.get.cancel({ gameId });
      const before = utils.play.get.getData({ gameId });
      put((d) => ({ ...d, ...shown }));
      return before && (Object.fromEntries(Object.keys(shown).map((k) => [k, before[k as keyof Loaded]])) as Partial<Loaded>);
    },
    onSuccess: ({ version }, { then }) => {
      put((d) => ({ ...d, version }));
      then?.();
    },
    onError: (error, { kept, from }, before) => {
      if (isUnauthorizedError(error)) {
        // The server can't be asked how it was.
        put((d) => ({ ...d, ...before }));
        if (kept) putBack(kept);
        if (kept && from && !openOverlay()) showOverlay(from);
      }
      return reload();
    },
  });
  /** The sheet it was typed in may be on its way out. */
  const saveSetup = (change: SetupChange) => setup.mutate({ ...change, from: openOverlay() });
  const remove = useMutation({
    mutationKey: setupSaves(gameId),
    scope: { id: `setup ${gameId}` },
    mutationFn: (playerId: string) => utils.client.play.removePlayer.mutate({ gameId, playerId }),
    onSuccess: ({ version }, playerId) => put((d) => ({ ...d, version, players: d.players.filter((p) => p.id !== playerId), scores: d.scores.filter((s) => s.unitId !== playerId) })),
    onError: reload,
  });

  const savingSetup = setup.isPending || remove.isPending;

  // Finishing it, or saving a correction. The sheet is covered first, so it enters what's typed, and takes no more until
  // the finished game is here: a score that comes after the finish is refused (P3-19).
  const [closing, close] = useState(false);
  const { mutate: finish, isPending: finishing } = useMutation({
    // Never held back until the phone is online again: by then someone may still be scoring.
    networkMode: "always",
    mutationFn: async () => {
      // One that can't be saved isn't in the result. The sheet says so, and they can try again.
      if (!(await saver.allSaved())) return false;
      await utils.client.play.finish.mutate({ gameId });
      return true;
    },
    onSuccess: (finished) => (finished ? reload() : undefined),
    onError: () => void reload(), // it may be finished all the same
    onSettled: () => close(false),
  });
  // Once what's typed is entered: a screen's own effects run before this one.
  useEffect(() => {
    if (closing && !savingSetup && !finishing) finish();
  }, [closing, savingSetup, finishing, finish]);

  // Refused because it's finished, and this phone hasn't heard that it is.
  const tooLate = saver.tooLate.length;
  useEffect(() => {
    const now = tooLate && utils.play.get.getData({ gameId });
    if (now && !gameLockState(now).isLocked) void utils.play.get.invalidate({ gameId });
  }, [tooLate, gameId, utils]);

  // The message that its crew was deleted may have been missed. A score that isn't theirs to save says so too, and reading
  // the game closes it if it's gone.
  const barred = Object.values(saver.refusals).includes(NO_ACCESS_WORD);
  useEffect(() => {
    if (barred) void utils.play.get.invalidate({ gameId });
  }, [barred, utils, gameId]);

  const reopen = trpc.play.reopen.useMutation();

  return {
    accountId,
    game,
    manage: data.access === "manage",
    locked,
    correcting,
    /** Open its scores to change. */
    reopen: () => reopen.mutateAsync({ gameId }).then(reload, reload),
    reopening: reopen.isPending,
    title: titleOf(game),
    mayScore: (unitId: string) => open && mine(unitId),
    enter: ({ unitId, round }: SheetCell, value: number | null) => enterCell({ kind: "score", unitId, label: labelOf(round) }, value),
    enterCell,
    unsaved: { status: saver.status, refusals: saver.refusals },
    /** Scores entered here that arrived late and lost to someone else's newer ones. */
    newer: { replaced: saver.replaced, answered: saver.answered, use: saver.useOlder, keep: saver.keepNewer },
    /** Scores entered here that it finished without. */
    tooLate: saver.tooLate,
    leaveSheet: saver.leave,
    retryAll: saver.retryAll,
    reset: saver.reset,
    anyUnsaved: saver.anyUnsaved,
    forgetUnsaved: saver.forgetAll,
    reload,
    saveSetup,
    savingSetup,
    /** It's on its way to being finished, and takes nothing more. */
    closing,
    finish: () => close(true),
    removePlayer: remove.mutate,
  };
}

const Game = createContext<ReturnType<typeof useGame> | null>(null);
/** The game this screen is in. */
export function useThisGame() {
  const game = useContext(Game);
  if (!game) throw new Error("not inside a game");
  return game;
}

/** One game and this phone's own entries for it, kept while its screens come and go. */
export function GameProvider({ gameId, children }: { gameId: string; children: ReactNode }) {
  const user = useAuthUser();
  // Never an old copy on the way back in: the scores entered since are in the server's.
  const { data, error } = trpc.play.get.useQuery({ gameId }, { ...LIVE_QUERY, enabled: !!user, gcTime: 0, retry: (n, e) => !isTerminalRefusal(e) && n < 1 });
  // Not on the screen that deletes it, which is on its way out.
  const [was] = useState(() => isDeleted(gameId));
  const inSettings = usePathname() === settingsPath(gameId);
  const deleted = was || (!inSettings && isDeleted(gameId));
  useLiveGame(user && gameId);
  const accountId = user?.id;
  // Its crew was deleted, or they can't see it any more: nothing they entered can be saved, now or later.
  const refused = error?.data?.code === "FORBIDDEN";
  useEffect(() => {
    if (refused && accountId) dropUnsent(accountId, gameId, window.localStorage);
  }, [refused, accountId, gameId]);
  const known = !!data || !!error || deleted;
  const arriving = useArriving();
  useLayoutEffect(() => {
    if (known) gameArrived(gameId);
  }, [known, gameId]);
  // Gone while it was open too: deleted, or no longer theirs to see.
  if (deleted || (error && (!data || isTerminalRefusal(error)))) {
    return (
      <Screen title="">
        <p className="px-4 py-6 type-body">{SHEET_WORD.gone}</p>
      </Screen>
    );
  }
  // `PlayFrame` has its sheet up already.
  if (!user || !data) return arriving?.id === gameId ? null : <PageFrame gameId={gameId} />;
  return <Loaded key={`${user.id} ${gameId}`} accountId={user.id} data={data}>{children}</Loaded>;
}

function Loaded({ accountId, data, children }: { accountId: string; data: Loaded; children: ReactNode }) {
  useEffect(() => makeCrewIn(data.id), [data.id]);
  return <Game value={useGame(accountId, data)}>{children}</Game>;
}
