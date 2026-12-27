"use client";

import { useEffect } from "react";
import type { PickableFace } from "@/components/parts/PersonFace";
import { trpc } from "@/lib/trpc-client";

const PAGE = 100;

/** A crew's people as faces to pick from: members first, then the invited. Undefined while they load. */
export function useCrewFaces(crewId: string | null, meId?: string | null): PickableFace[] | undefined {
  const options = { enabled: !!crewId, getNextPageParam: (last: { nextCursor: { name: string; id: string } | null }) => last.nextCursor };
  const members = trpc.people.list.useInfiniteQuery({ crewId: crewId ?? "", state: "member", limit: PAGE }, options);
  const invited = trpc.people.list.useInfiniteQuery({ crewId: crewId ?? "", state: "pending", limit: PAGE }, options);
  useEffect(() => {
    for (const list of [members, invited]) if (list.hasNextPage && !list.isFetchingNextPage && !list.isError) void list.fetchNextPage();
  }, [members, invited]);
  if (!members.data || !invited.data) return undefined;
  const faces = [members.data, invited.data].flatMap((d, i) =>
    d.pages.flatMap((p) => p.people).map((p): PickableFace => ({ id: p.id, name: p.name, mark: p.account?.avatar_mark, photo: p.account?.avatar_url, pending: i === 1 })),
  );
  return [...faces.filter((f) => f.id === meId), ...faces.filter((f) => f.id !== meId)];
}
