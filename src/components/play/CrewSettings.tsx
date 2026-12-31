"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/parts/Button";
import { ChoiceRow } from "@/components/parts/ChoiceRow";
import { CrewPageHeader } from "@/components/parts/CrewHeader";
import { CrewLookFields } from "@/components/parts/CrewLookFields";
import { CrewMarks } from "@/components/parts/CrewMarks";
import { BottomSheet } from "@/components/parts/Overlay";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { SettingsRow, SettingsZone } from "@/components/parts/SettingsRow";
import { TextField } from "@/components/parts/TextField";
import { goUp, leaveForGood } from "@/hooks/goUp";
import { useLiveCrew } from "@/hooks/useLive";
import { useKept } from "@/hooks/useKept";
import { useOverlay } from "@/hooks/useOverlay";
import { useAuthUser } from "@/lib/auth-context";
import { isUnauthorizedError } from "@/lib/authExpiry";
import { crewChanged, crewSaves, showCrew, type CrewLooks } from "@/lib/crewChange";
import { LIVE_QUERY } from "@/lib/queryConfig";
import { isSignedOut, putBack } from "@/lib/signedOut";
import { isTerminalRefusal } from "@/lib/terminalRefusal";
import { trpc } from "@/lib/trpc-client";
import { CREW_SETTINGS_WORD, CREWS_WORD, GEAR_WORD, NEW_CREW_WORD } from "@/lib/vocabulary";
import type { AppRouter } from "@/server/router";
import { Failed } from "./Failed";
import { isGone, NoCrew } from "./NoCrew";
import { crewTabLeft } from "./openedFrom";
import { crewPath, CREWS_ARCHIVED } from "./paths";
import { TabScreen } from "./TabScreen";

type Crew = inferRouterOutputs<AppRouter>["crews"]["get"];
const LONGEST = 80;
const ICONS = "icons";
const NO_GAMES: readonly string[] = [];

/** Behind a crew's gear, at /crews/[crewId]/settings. It saves as you go. */
export function CrewSettings({ crewId }: { crewId: string }) {
  const user = useAuthUser();
  const router = useRouter();
  const crew = trpc.crews.get.useQuery({ crewId }, { ...LIVE_QUERY, enabled: !!user, retry: (n, e) => !isTerminalRefusal(e) && n < 2 });
  useLiveCrew(crew.data?.id, NO_GAMES);
  const [leaving, leave] = useState(false);
  const [back] = useState(() => crewPath(crewId, crewTabLeft(crewId)));
  const gone = !leaving && isGone(crew);
  // An archived crew has no gear, and neither does someone who isn't an admin.
  const shut = !leaving && !gone && !!crew.data && (crew.data.access !== "manage" || !!crew.data.archived_at);
  useEffect(() => {
    if (shut) goUp(router, back);
  }, [shut, router, back]);

  if (gone) return <NoCrew crew={crew} />;
  if (!crew.data || shut) return <TabScreen tab="crews" band={<div className="h-[72px] shrink-0 xl:h-[68px] bg-raised" />}>{null}</TabScreen>;
  return (
    <TabScreen tab="crews" band={<CrewPageHeader crew={crew.data} page={CREW_SETTINGS_WORD.title} back={back} />}>
      <div className="flex w-full max-w-[576px] flex-col gap-4 max-xl:mx-auto">
        <Look crew={crew.data} />
        <End crew={crew.data} onLeaving={leave} />
      </div>
    </TabScreen>
  );
}

function Look({ crew }: { crew: Crew }) {
  const queries = useQueryClient();
  const utils = trpc.useUtils();
  const { open, show, close } = useOverlay();
  /** While it's being typed. */
  const [typed, setTyped, brought] = useKept<string | null>("crewName", null);
  /** As it is this moment: a name left for a color changes both at once, with no drawing between them. */
  const now = (): CrewLooks => {
    const { name, color, mark } = utils.crews.get.getData({ crewId: crew.id }) ?? crew;
    return { name, color, mark };
  };
  /** As last saved, to go back to. */
  const saved = useRef<CrewLooks>(crew);
  const mutationKey = crewSaves(crew.id);
  const save = useMutation({
    mutationKey,
    scope: { id: mutationKey.join() },
    mutationFn: (change: Partial<CrewLooks>) => utils.client.crews.update.mutate({ crewId: crew.id, ...change }),
    // Said here, by what it's about.
    meta: { suppressErrorToast: true },
    onMutate: (change) => {
      if (queries.isMutating({ mutationKey }) <= 1) saved.current = now();
      showCrew(queries, crew.id, { ...now(), ...change });
    },
    onSuccess: (is) => {
      saved.current = is;
      // The last of several taps is what counts: an earlier one's answer would show its own color for a moment.
      if (queries.isMutating({ mutationKey }) <= 1) showCrew(queries, crew.id, is);
    },
    onError: (error, { name }) => {
      if (queries.isMutating({ mutationKey }) <= 1) showCrew(queries, crew.id, saved.current);
      if (name && isUnauthorizedError(error)) putBack({ crewName: name });
    },
  });
  const change = (to: Partial<CrewLooks>) => {
    const is = now();
    if (Object.entries(to).some(([k, v]) => is[k as keyof CrewLooks] !== v)) save.mutate(to);
  };
  const named = () => {
    if (isSignedOut()) return;
    const name = typed?.trim();
    setTyped(null);
    // An emptied one goes back to what it was.
    if (name) change({ name });
  };
  return (
    <>
      <SettingsZone label={CREW_SETTINGS_WORD.crew} />
      {save.isError && !isUnauthorizedError(save.error) && <p role="alert" className="type-sub text-danger-text">{CREW_SETTINGS_WORD.notSaved}</p>}
      <section className="flex flex-col gap-2">
        <SectionLabel>{NEW_CREW_WORD.name}</SectionLabel>
        <TextField
          aria-label={NEW_CREW_WORD.name} maxLength={LONGEST} autoComplete="off" autoCapitalize="words" enterKeyHint="done"
          // Brought back after signing in again, it isn't saved until it's left.
          autoFocus={brought} value={typed ?? crew.name} onChange={(e) => setTyped(e.target.value)} onBlur={named} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </section>
      <CrewLookFields color={crew.color} mark={crew.mark} onColor={(color) => change({ color })} onIcon={() => show(ICONS)} />
      {open === ICONS && (
        <BottomSheet title={CREW_SETTINGS_WORD.icon} onClose={close} action={<Button size="full" onClick={close}>{CREW_SETTINGS_WORD.done}</Button>}>
          <CrewMarks color={crew.color} value={crew.mark} onPick={(mark) => change({ mark })} />
        </BottomSheet>
      )}
    </>
  );
}

/** Keep its history, or delete it: asked in the row itself. */
function End({ crew, onLeaving }: { crew: Crew; onLeaving: (leaving: boolean) => void }) {
  const router = useRouter();
  const queries = useQueryClient();
  const { client } = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [how, choose] = useState<"keep" | "delete">("keep");
  const has = trpc.crewPage.ending.useQuery({ crewId: crew.id }, { enabled: open, staleTime: 0 });
  const end = useMutation({
    mutationFn: (to: "keep" | "delete") => (to === "keep" ? client.crews.archive : client.crews.delete).mutate({ crewId: crew.id }),
    // Its page is gone the moment this is done, and says so. This one is on its way out.
    onMutate: (to) => onLeaving(to === "delete"),
    onSuccess: (_, to) => {
      const today = new Date().toISOString();
      if (to === "delete") leaveForGood(router, crewPath(crew.id), CREWS_ARCHIVED);
      // Archived, its settings close by themselves, on whoever's phone they're open.
      crewChanged(queries, { crewId: crew.id, name: crew.name, color: crew.color, mark: crew.mark, archivedAt: to === "keep" ? today : crew.archived_at, deletedAt: to === "delete" ? today : null });
    },
    onError: () => onLeaving(false),
  });
  const busy = end.isPending || end.isSuccess;
  return (
    <>
      <SettingsZone label={GEAR_WORD.danger} danger />
      <SettingsRow icon={Trash2} tone="danger" title={CREW_SETTINGS_WORD.end} sub={CREW_SETTINGS_WORD.endHint} open={open} onClick={() => !busy && setOpen(!open)}>
        <div className="flex flex-col gap-2 p-3">
          {!has.data ? (has.error ? <Failed onRetry={() => void has.refetch()} /> : <p className="type-sub text-quiet">{CREWS_WORD.loading}</p>) : (
            <>
              <div role="radiogroup" aria-label={CREW_SETTINGS_WORD.end} className="flex flex-col gap-2">
                <ChoiceRow title={CREW_SETTINGS_WORD.keep} sub={CREW_SETTINGS_WORD.keepLine(has.data.on)} on={how === "keep"} onPick={() => choose("keep")} tall={false} />
                <ChoiceRow title={CREW_SETTINGS_WORD.delete} sub={CREW_SETTINGS_WORD.deleteLine(has.data.games, has.data.on)} on={how === "delete"} onPick={() => choose("delete")} tall={false} />
              </div>
              <div className="flex justify-end gap-2">
                <Button kind="outline" disabled={busy} onClick={() => setOpen(false)}>{CREW_SETTINGS_WORD.cancel}</Button>
                <Button kind={how === "keep" ? "settle" : "dangerDo"} disabled={busy} onClick={() => end.mutate(how)}>{how === "keep" ? CREW_SETTINGS_WORD.keepDo : CREW_SETTINGS_WORD.deleteDo}</Button>
              </div>
            </>
          )}
        </div>
      </SettingsRow>
    </>
  );
}
