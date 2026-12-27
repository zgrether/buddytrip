"use client";

import { useMutation } from "@tanstack/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { createContext, useContext, type ReactNode } from "react";
import { HeaderBand } from "@/components/parts/HeaderBand";
import { useEntrySaver } from "@/hooks/useEntrySaver";
import { setupSaves, useLiveGame } from "@/hooks/useLive";
import { useAuthUser } from "@/lib/auth-context";
import { gameLockState } from "@/lib/gameLifecycle";
import { LIVE_QUERY } from "@/lib/queryConfig";
import { sheetById } from "@/lib/sheets/library";
import type { SheetCell } from "@/lib/sheets/cells";
import { labelOf } from "@/lib/sheets/result";
import { isTerminalRefusal } from "@/lib/terminalRefusal";
import { trpc } from "@/lib/trpc-client";
import type { AppRouter } from "@/server/router";
import { SHEET_WORD } from "@/lib/vocabulary";
import { HOME } from "./paths";

type Loaded = inferRouterOutputs<AppRouter>["play"]["get"];
export type Setup = inferRouterInputs<AppRouter>["play"]["saveSetup"]["setup"];
/** A change to a game's setup, and the game as it looks with it, so the screen doesn't wait for the server. */
export interface SetupChange {
  setup: Setup;
  shown: Partial<Loaded>;
  /** What can only be done once it's saved. */
  then?: () => void;
}

function useGame(accountId: string, data: Loaded) {
  const gameId = data.id;
  const utils = trpc.useUtils();
  const saver = useEntrySaver(accountId, gameId, data);
  const game = { ...data, ...saver.shown };
  const { isLocked: locked, isCorrecting: correcting } = gameLockState(game);
  const open = game.scoringEnabled && !locked;
  const groups = new Set(game.groups.map((g) => g.id));
  const me = game.players.find((p) => p.id === data.meId);
  const put = (change: (d: Loaded) => Loaded) => utils.play.get.setData({ gameId }, (d) => d && change(d));
  const reload = () => utils.play.get.invalidate({ gameId });

  // One at a time, each on the version the one before it made.
  const setup = useMutation({
    mutationKey: setupSaves(gameId),
    scope: { id: `setup ${gameId}` },
    mutationFn: (change: SetupChange) => utils.client.play.saveSetup.mutate({ gameId, version: utils.play.get.getData({ gameId })!.version, setup: change.setup }),
    onMutate: async ({ shown }) => {
      // A read already on its way would put back what this changes. The save's own message brings another.
      await utils.play.get.cancel({ gameId });
      put((d) => ({ ...d, ...shown }));
    },
    onSuccess: ({ version }, { then }) => {
      put((d) => ({ ...d, version }));
      then?.();
    },
    onError: reload,
  });
  const remove = useMutation({
    mutationKey: setupSaves(gameId),
    scope: { id: `setup ${gameId}` },
    mutationFn: (playerId: string) => utils.client.play.removePlayer.mutate({ gameId, playerId }),
    onSuccess: ({ version }, playerId) => put((d) => ({ ...d, version, players: d.players.filter((p) => p.id !== playerId), scores: d.scores.filter((s) => s.unitId !== playerId) })),
    onError: reload,
  });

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
    title: game.name ?? sheetById(game.sheet)?.name ?? "",
    mayScore: (unitId: string) => open && (data.access === "manage" || unitId === me?.id || (!!me?.groupId && unitId === me.groupId)),
    enter: ({ unitId, round }: SheetCell, value: number | null) => saver.enter({ kind: "score", unitId, label: labelOf(round), owner: groups.has(unitId) ? "group" : "player" }, value),
    unsaved: { status: saver.status, refusals: saver.refusals },
    retryAll: saver.retryAll,
    reset: saver.reset,
    reload,
    saveSetup: setup.mutate,
    savingSetup: setup.isPending || remove.isPending,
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
  const { data, error } = trpc.play.get.useQuery({ gameId }, { ...LIVE_QUERY, enabled: !!user, gcTime: 0 });
  useLiveGame(user && gameId);
  // Gone while it was open too: deleted, or no longer theirs to see.
  if (error && (!data || isTerminalRefusal(error))) {
    return (
      <Screen title="">
        <p className="px-4 py-6 type-body">{SHEET_WORD.gone}</p>
      </Screen>
    );
  }
  if (!user || !data) return <Screen title="" />;
  return <Loaded key={`${user.id} ${gameId}`} accountId={user.id} data={data}>{children}</Loaded>;
}

function Loaded({ accountId, data, children }: { accountId: string; data: Loaded; children: ReactNode }) {
  return <Game value={useGame(accountId, data)}>{children}</Game>;
}

export function Screen({ children, back = HOME, ...band }: Omit<Parameters<typeof HeaderBand>[0], "back"> & { back?: string; children?: ReactNode }) {
  return (
    <div className="flex h-dvh flex-col bg-page text-ink">
      <HeaderBand back={back} {...band} />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
    </div>
  );
}
