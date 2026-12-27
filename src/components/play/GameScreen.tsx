"use client";

import type { inferRouterOutputs } from "@trpc/server";
import { CrewDot } from "@/components/parts/CrewDot";
import { HeaderBand } from "@/components/parts/HeaderBand";
import { useEntrySaver } from "@/hooks/useEntrySaver";
import { useAuthUser } from "@/lib/auth-context";
import { gameLockState } from "@/lib/gameLifecycle";
import { sheetById } from "@/lib/sheets/library";
import { trpc } from "@/lib/trpc-client";
import type { AppRouter } from "@/server/router";
import { SHEET_WORD } from "@/lib/vocabulary";
import { HOME } from "./paths";
import { ScoreSheet } from "./ScoreSheet";

/** One game, at /game/[gameId]. */
export function GameScreen({ gameId }: { gameId: string }) {
  const user = useAuthUser();
  const { data, error } = trpc.play.get.useQuery({ gameId }, { enabled: !!user });
  if (error && !data) {
    return (
      <Screen title="">
        <p className="px-4 py-6 type-body">{SHEET_WORD.gone}</p>
      </Screen>
    );
  }
  if (!user || !data) return <Screen title="" />;
  return <Sheet key={`${user.id} ${gameId}`} accountId={user.id} data={data} />;
}

type Loaded = inferRouterOutputs<AppRouter>["play"]["get"];

function Sheet({ accountId, data }: { accountId: string; data: Loaded }) {
  const { shown, status, refusals, enter, retryAll } = useEntrySaver(accountId, data.id, data);
  const game = shown ?? data;
  const open = game.scoringEnabled && !gameLockState(game).isLocked;
  const groups = new Set(game.groups.map((g) => g.id));
  const me = game.players.find((p) => p.id === data.meId);
  return (
    <Screen
      title={game.name ?? sheetById(game.sheet)?.name ?? ""}
      crew={data.crew?.color}
      right={data.crew && <span role="img" aria-label={data.crew.name} className="inline-flex pr-2 pl-1.5"><CrewDot color={data.crew.color} mark={data.crew.mark} /></span>}
    >
      <ScoreSheet
        game={game}
        mayScore={(unitId) => open && (data.access === "manage" || unitId === me?.id || (!!me?.groupId && unitId === me.groupId))}
        onEnter={({ unitId, round }, value) => enter({ kind: "score", unitId, label: String(round), owner: groups.has(unitId) ? "group" : "player" }, value)}
        unsaved={{ status, refusals }}
        onRetry={retryAll}
      />
    </Screen>
  );
}

function Screen({ children, ...band }: Omit<Parameters<typeof HeaderBand>[0], "back"> & { children?: React.ReactNode }) {
  return (
    <div className="flex h-dvh flex-col bg-page text-ink">
      <HeaderBand back={HOME} {...band} />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
    </div>
  );
}
