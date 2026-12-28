import type { ReactNode } from "react";
import type { TeamColorName } from "@/lib/storedNames";

export interface MatchCardSide {
  names: string[];
  /** In a competition: its color marks the names, and the side when it leads. */
  team?: TeamColorName;
}
const teamColor = (team: TeamColorName, part: "" | "-tint" = "") => `var(--color-team-${team}${part})`;

/** "3&2": the & set small, because the condensed one reads as a digit. */
export function Margin({ text }: { text: string }) {
  const [up, left] = text.split("&");
  return left === undefined ? <>{text}</> : <>{up}<span className="mx-0.5 type-meta">&amp;</span>{left}</>;
}

/** `ds.match_card`: a match's two sides, and how it stands between them. The side that leads is tinted. */
export function MatchCard({ a, b, leader, status, sub }: {
  a: MatchCardSide;
  b: MatchCardSide;
  /** Null: level, or not started. */
  leader: "A" | "B" | null;
  /** "1 UP", "AS" or "3&2". */
  status: string;
  sub: string;
}) {
  const ahead = leader === "A" ? a : leader === "B" ? b : null;
  const side = (of: MatchCardSide, right: boolean): ReactNode => (
    <span
      data-leads={ahead === of || undefined}
      className={`flex min-w-0 flex-1 flex-col justify-center gap-[3px] px-3.5 py-2.5 ${right ? "items-end text-right" : ""} ${ahead === of && !of.team ? "bg-chosen" : ""}`}
      style={ahead === of && of.team ? { background: teamColor(of.team, "-tint") } : undefined}
    >
      {of.names.map((name, i) => (
        <span key={i} className={`flex max-w-full items-center gap-1.5 ${right ? "flex-row-reverse" : ""}`}>
          {of.team && <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: teamColor(of.team) }} />}
          <span className="truncate type-body-strong">{name}</span>
        </span>
      ))}
    </span>
  );
  return (
    <div data-testid="match-card" className="flex min-h-16 shrink-0 overflow-hidden rounded-xl border-[1.5px] border-line bg-card">
      {side(a, true)}
      <span
        className={`flex w-[76px] shrink-0 flex-col items-center justify-center gap-0.5 text-center ${ahead ? (ahead.team ? "" : "bg-pen-text text-card") : "bg-raised"}`}
        style={ahead?.team ? { background: teamColor(ahead.team), color: `var(--color-on-team-${ahead.team})` } : undefined}
      >
        <span className="whitespace-nowrap type-score uppercase"><Margin text={status} /></span>
        <span className={`type-meta ${ahead ? "" : "text-quiet"}`}>{sub}</span>
      </span>
      {side(b, false)}
    </div>
  );
}
