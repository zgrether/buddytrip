"use client";

import { useState } from "react";
import { Button } from "@/components/parts/Button";
import { PeopleTable, type PeopleRow } from "@/components/parts/PeopleTable";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { trpc } from "@/lib/trpc-client";
import { CREWS_WORD } from "@/lib/vocabulary";
import { Failed } from "./Failed";

/** How many people a table begins with. */
const FIRST = 10;

/** Who has played and won what in a crew. Games are score sheets; a round of golf is only played. */
export function CrewStats({ crewId }: { crewId: string }) {
  const { data, error, refetch } = trpc.crewPage.stats.useQuery({ crewId }, { staleTime: 0 });
  if (!data) return error ? <Failed onRetry={() => void refetch()} /> : null;
  if (!data.games && !data.rounds) return <p className="px-1 type-sub text-quiet">{CREWS_WORD.noStats}</p>;
  const since = data.since && CREWS_WORD.since(new Date(data.since).getFullYear());
  const golfers = data.people.filter((p) => p.rounds > 0).sort((a, b) => b.rounds - a.rounds || a.name.localeCompare(b.name));
  return (
    <div className="grid w-full max-w-[680px] gap-[18px] max-xl:mx-auto">
      {data.games > 0 && <Section title={CREWS_WORD.gamesCount(data.games)} since={since} heads={[CREWS_WORD.played, CREWS_WORD.wins]} rows={data.people.filter((p) => p.played > 0).map((p) => ({ ...p, counts: [p.played, p.won] }))} />}
      {data.rounds > 0 && <Section title={CREWS_WORD.golfCount(data.rounds)} since={data.games ? null : since} heads={[CREWS_WORD.rounds]} rows={golfers.map((p) => ({ ...p, counts: [p.rounds] }))} />}
    </div>
  );
}

function Section({ title, since, heads, rows }: { title: string; since: string | null; heads: string[]; rows: PeopleRow[] }) {
  const [all, showAll] = useState(false);
  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex min-h-6 items-center justify-between px-1">
        <SectionLabel>{title}</SectionLabel>
        {since && <span className="type-label text-quiet">{since}</span>}
      </div>
      <PeopleTable label={title} heads={heads} rows={all ? rows : rows.slice(0, FIRST)} />
      {!all && rows.length > FIRST && <Button kind="outline" size="full" onClick={() => showAll(true)}>{CREWS_WORD.allPeople(rows.length)}</Button>}
    </section>
  );
}
