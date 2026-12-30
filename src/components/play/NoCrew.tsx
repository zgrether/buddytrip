import { useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button, buttonLook } from "@/components/parts/Button";
import { crewChanged } from "@/lib/crewChange";
import { ARCHIVED_CREWS_WORD, CREWS_WORD } from "@/lib/vocabulary";
import type { AppRouter } from "@/server/router";
import { Failed } from "./Failed";
import { CREWS } from "./paths";
import { TabScreen } from "./TabScreen";
import { useRestoreCrew } from "./useRestoreCrew";

type Crew = inferRouterOutputs<AppRouter>["crews"]["get"];
/** The read of a crew, as its page and its settings have it. A refused one keeps what was there before. */
interface CrewRead { data?: Crew; error: { data?: { code?: string } | null } | null; refetch: () => unknown }

const refused = (crew: CrewRead) => crew.error?.data?.code === "FORBIDDEN";
/** There is no crew to show: it can't be seen, was deleted, or couldn't be read. */
export const isGone = (crew: CrewRead) => refused(crew) || !!crew.data?.deleted_at || (!!crew.error && !crew.data);

export function NoCrew({ crew }: { crew: CrewRead }) {
  if (crew.data?.deleted_at) return <Deleted crew={crew.data} refused={refused(crew)} />;
  if (!refused(crew)) return <TabScreen tab="crews"><Failed onRetry={() => void crew.refetch()} /></TabScreen>;
  return <Says title={CREWS_WORD.gone} line={CREWS_WORD.goneLine} />;
}

/** Deleted while they were in it: it's said by name, and an admin can bring it back. */
function Deleted({ crew, refused }: { crew: Crew; refused: boolean }) {
  const queries = useQueryClient();
  const { id: crewId, name, color, mark, archived_at: archivedAt } = crew;
  const restore = useRestoreCrew(crewId, () => crewChanged(queries, { crewId, name, color, mark, archivedAt, deletedAt: null }));
  const admin = crew.access === "manage";
  // An admin can read a deleted crew for as long as it can be restored.
  if (crew.gone || (admin && refused)) return <Says title={CREWS_WORD.deleted(name)} />;
  if (!admin) return <Says title={CREWS_WORD.deleted(name)} line={CREWS_WORD.deletedLine} />;
  return (
    <Says title={CREWS_WORD.deleted(name)} line={CREWS_WORD.deletedAdminLine}>
      <Button kind="settle" disabled={restore.isPending} onClick={() => restore.mutate()}>{ARCHIVED_CREWS_WORD.restore}</Button>
    </Says>
  );
}

const Says = ({ title, line, children }: { title: string; line?: string; children?: ReactNode }) => (
  <TabScreen tab="crews">
    <div className="flex flex-col items-start gap-3 px-1 pt-2">
      <div className="flex flex-col gap-1">
        <h1 className="type-sheet-title wrap-anywhere">{title}</h1>
        {line && <p className="type-body text-quiet">{line}</p>}
      </div>
      <div className="flex gap-2">
        {children}
        <Link replace href={CREWS} className={buttonLook("outline")}>{CREWS_WORD.toCrews}</Link>
      </div>
    </div>
  </TabScreen>
);
