import type { inferRouterOutputs } from "@trpc/server";
import { useEffect } from "react";
import type { PickableFace } from "@/components/parts/PersonFace";
import { useCrewFaces } from "@/hooks/useCrewFaces";
import { showOverlay } from "@/hooks/useOverlay";
import { useAuthUser } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc-client";
import type { AppRouter } from "@/server/router";
import { NO_CREW, START } from "./paths";

/** Who a game being started can be played with. */
export interface Table {
  crew: inferRouterOutputs<AppRouter>["crews"]["mine"][number] | null;
  /** The crew's people. Null with no crew. */
  faces: PickableFace[] | null;
  me: { id: string; name: string };
}

/** Null while it loads. A crew that isn't there, or a `known` game that isn't, starts over. */
export function useTable(crewId: string, known = true): Table | null {
  const user = useAuthUser();
  const crews = trpc.crews.mine.useQuery(undefined, { enabled: !!user });
  const me = trpc.users.getMe.useQuery(undefined, { enabled: !!user });
  const crew = crews.data?.find((c) => c.id === crewId && !c.archived_at && !c.deleted_at) ?? null;
  const lost = !known || (!!crews.data && !crew && crewId !== NO_CREW);
  useEffect(() => {
    if (lost) showOverlay(START);
  }, [lost]);
  const faces = useCrewFaces(crew?.id ?? null, crew?.myPersonId);
  if (!user || !crews.data || !me.data || lost || (crew && !faces)) return null;
  return { crew, faces: faces ?? null, me: { id: user.id, name: me.data.name } };
}
