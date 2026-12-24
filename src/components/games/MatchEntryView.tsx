"use client";

import { useState } from "react";
import { MatchResultBanner, matchDefeatText } from "@/components/games/MatchResultBanner";
import { ChevronLeft, Table2, Settings } from "lucide-react";
import { buildDecided, matchState, strokeHoles, type DecidedHole } from "@/lib/matchPlay";
import { NO_GLORIOUS, isGloriousHole, type GloriousConfig } from "@/lib/gloriousHoles";
import { StrokeKeypad } from "./StrokeKeypad";
import { MatchCard } from "./MatchCard";
import type { SidePlayer } from "./MatchSides";
import { fitName, ENTRY_NAME_CAPACITY_EM } from "@/lib/nameLadder";
import { NavArrow, BottomCTA } from "./entryChrome";
import { Avatar } from "@/components/Avatar";
import { GolfChip } from "./GolfChip";
import { ScoreSaveBadge } from "./ScoreSaveBadge";
import { UnsavedScoresBanner } from "./UnsavedScoresBanner";
import { golfWord } from "./golfScore";
import { strokeIndexOf } from "@/lib/strokePlayConfig";
import {
  parseScoreCellKey,
  scoreCellKey,
  unconfirmedOnHole,
  unconfirmedCount,
  type ScoreUnit,
  type Participant,
  type ScoreValues,
  type CellSaveState,
  type SaveStatusMap,
} from "./types";

/**
 * MatchEntryView — the per-hole entry surface for singles match play (Slice B).
 * It is the Slice A entry view with three things layered on (the only deltas):
 *   1. a MatchCard pinned per match group,
 *   2. a stroke pip + gross/net subtitle on the receiving player's cell,
 *   3. rows GROUPED by match (one strip + its two rows; repeats for a foursome).
 *
 * Everything else — keypad (tap-to-commit, no auto-advance), hole nav, segmented
 * progress — is Slice A verbatim (shared `entryChrome` + `StrokeKeypad`).
 *
 * Persistence-agnostic: data in via props, commits out via onChange/onClear; the
 * parent owns persistence. Match state is the SHARED, frozen `matchState`.
 */
export interface MatchGroupData {
  matchId: string;
  label: string;
  a: Participant;
  b: Participant;
  /** Per-side player lists (Match-Play Parity item 3) — one entry for a 1v1,
   *  two for a 2v2 — so surfaces can render the shared stacked `SideChips`
   *  renderer instead of the collapsed "R & B" single-line name on `a`/`b`.
   *  Optional: absent (or single-entry) falls back to the compact single name. */
  aPlayers?: SidePlayer[];
  bPlayers?: SidePlayer[];
  strokesA: number; // handicap strokes A receives (usually 0)
  strokesB: number;
  /** Team colors (Slice D) — the strip tints the leader in the side's team
   *  color. Omit for the neutral standalone (non-team) default. */
  leftColor?: string;
  rightColor?: string;
  /** What THIS match is worth: its own `point_value` override, else the game's
   *  even share (`points_distribution.value`). The `?? ` order is the award rule
   *  the server applies — the two must not disagree, so it is resolved once where
   *  the matches are built rather than per surface. */
  pointValue?: number;
}

interface MatchEntryViewProps {
  gameName: string;
  units: ScoreUnit[];
  matches: MatchGroupData[];
  values: ScoreValues;
  onChange: (participantId: string, unitLabel: string, value: number) => void;
  onClear?: (participantId: string, unitLabel: string) => void;
  currentHole?: number;
  onHoleChange?: (hole: number) => void;
  onFinish?: () => void;
  onBack?: () => void;
  onOpenGrid?: () => void;
  /** App-bar subtitle (defaults to "Hole N of N"). */
  subtitle?: string;
  /** Bottom-CTA label when the card is complete/over (defaults to "Finish"). */
  finishLabel?: string;
  finishSubtext?: string;
  /** Current user's id — appends "(you)" to their name on the board + rows. */
  meId?: string | null;
  /** Per-cell save state (Connectivity Layer 1) — drives the cell badges + the
   *  unsaved-scores banner. Keyed by `${participantId}:${unitLabel}`. */
    saveStatus?: SaveStatusMap;
  /** cellKey → the server's own sentence for a TERMINALLY refused cell (#1230).
   *  Passed straight to the banner, which uses it to explain the failure and to
   *  hide a Retry that could not work. Persistence-agnostic: this view takes it
   *  as a prop like every other piece of save state. */
  refusals?: Record<string, string>;
  /** Re-fire the save for a flagged cell. */
  onRetryCell?: (participantId: string, unitLabel: string) => void;
  /** Open a settings surface from the header gear — the SAME optional slot
   *  `ScoreEntryView` has. Omitted trip-side, where `GameChrome` publishes the
   *  gear to the app bar instead; supplied by a standalone caller that owns its
   *  own header (Quick Play). Additive and generic: no caller learns anything
   *  about another. */
  onConfig?: () => void;
  /** #550: hide the view's own header — as a panel the app bar carries
   *  back/title + the scorecard action, so this second header is dropped. */
  hideHeader?: boolean;
  /**
   * A strip rendered directly under the app bar, above the match board — the
   * slot Quick Play's side-bet tracker occupies. A NODE, not data: this view
   * knows nothing about money, and a round with no bets passes nothing, so the
   * surface is byte-identical to what it was before side bets existed.
   */
  banner?: React.ReactNode;
  /** Glorious Finishing Holes weight (2× the last N) for the live match state.
   *  Omit for standard match play. */
  glorious?: GloriousConfig;
}

export function MatchEntryView({
  gameName,
  units,
  matches,
  values,
  onChange,
  onClear,
  currentHole,
  onHoleChange,
  onFinish,
  onBack,
  onOpenGrid,
  subtitle,
  finishLabel = "Finish",
  finishSubtext = "Saves results · shows final standings",
  meId,
  saveStatus = {},
  refusals,
  onRetryCell,
  onConfig,
  banner,
  hideHeader = false,
  glorious = NO_GLORIOUS,
}: MatchEntryViewProps) {
  const [holeInternal, setHoleInternal] = useState(currentHole ?? 1);
  const hole = currentHole ?? holeInternal;
  const setHole = (h: number) => {
    if (onHoleChange) onHoleChange(h);
    else setHoleInternal(h);
  };
  const goHole = (h: number) => {
    if (h >= 1 && h <= units.length) setHole(h);
  };

  const unit = units[hole - 1];
  const label = unit?.label ?? String(hole);
  const valueFor = (pid: string, l: string) => values[pid]?.[l];
  // The ONE predicate — `hole` here IS the engine position (units[hole-1] is the
  // current unit), so no label-parsing/re-derivation needed.
  const holeIsGlorious = isGloriousHole(hole, glorious);

  // The course's per-hole stroke index (from the snapshot units). Threading it
  // into the live display makes pips + the live net land on the COURSE's
  // handicap holes — matching the server's scoring — instead of falling back to
  // sequential "first N holes" (the bug: strokeHoles/buildDecided were called
  // with no index here, while the board + server pass it).
  const scIndex = strokeIndexOf(units);

  // Opt-in "play it out" for decided matches (dead holes become editable again).
  const [playOut, setPlayOut] = useState<Set<string>>(new Set());

  // Per-match derived state (from the SHARED frozen matchState).
  const groups = matches.map((m) => {
    const decided = buildDecided(values[m.a.id] ?? {}, values[m.b.id] ?? {}, m.strokesA, m.strokesB, scIndex, units.length);
    const st = matchState(decided, units.length, glorious);
    const strokeHolesA = strokeHoles(m.strokesA, scIndex);
    const strokeHolesB = strokeHoles(m.strokesB, scIndex);
    // A hole is "dead" for a decided match once it's past the close-out hole.
    const isDeadHole = (h: number) => st.closed && h > st.thru;
    return { m, decided, st, strokeHolesA, strokeHolesB, isDeadHole };
  });

  const participantMatch = new Map<string, (typeof groups)[number]>();
  for (const g of groups) {
    participantMatch.set(g.m.a.id, g);
    participantMatch.set(g.m.b.id, g);
  }
  const allParticipants = matches.flatMap((m) => [m.a, m.b]);

  const isInteractive = (pid: string, h: number) => {
    const g = participantMatch.get(pid)!;
    if (g.isDeadHole(h) && !playOut.has(g.m.matchId)) return false;
    return true;
  };
  // Participants who still need to score hole h (their match isn't decided-dead there).
  const requiredOn = (h: number, l: string) =>
    allParticipants.filter((p) => {
      const g = participantMatch.get(p.id)!;
      return !(g.isDeadHole(h)) && valueFor(p.id, l) == null;
    });

  // Active player (keypad target) — DERIVED, hole-scoped override (Slice A pattern).
  const [override, setOverride] = useState<{ hole: number; pid: string } | null>(null);
  // The cell just committed — gets the one-shot eagle/birdie celebration.
  const [lastCommit, setLastCommit] = useState<{ hole: number; pid: string } | null>(null);
  const interactiveHere = allParticipants.filter((p) => isInteractive(p.id, hole));
  const activePid =
    override && override.hole === hole && interactiveHere.some((p) => p.id === override.pid)
      ? override.pid
      : (interactiveHere.find((p) => valueFor(p.id, label) == null)?.id ?? null);
  const activeParticipant = allParticipants.find((p) => p.id === activePid) ?? null;

  // ── Save status (Connectivity Layer 1) ────────────────────────────────
  const errorCount = Object.values(saveStatus).filter((s) => s === "error").length;
  const retryAll = () => {
    for (const [k, s] of Object.entries(saveStatus)) {
      if (s !== "error") continue;
      const { participantId, unitLabel } = parseScoreCellKey(k);
      onRetryCell?.(participantId, unitLabel);
    }
  };

  // ── Confirmation gate (Spec 1a — honest advance) ──────────────────────────
  // Gate on the cells that must be scored THIS hole (interactive, non-dead ones).
  const holeGate = unconfirmedOnHole(saveStatus, interactiveHere.map((p) => p.id), label);
  const gameGate = unconfirmedCount(saveStatus);
  // "— retry above" is GONE. It pointed at two different controls already
  // (`UnsavedScoresBanner`'s Retry-all at the top, the per-cell badge on the
  // row), and the failing cell's own Retry now sits in the keypad directly
  // beneath this line. A direction is worse than a button, and worse still when
  // it has three possible referents.
  const advanceReason = holeGate.errored > 0
    ? `${holeGate.errored} score${holeGate.errored > 1 ? "s" : ""} didn’t save`
    : holeGate.saving > 0
      ? "Saving scores…"
      : undefined;
  const finishReason = gameGate.errored > 0
    ? `${gameGate.errored} score${gameGate.errored > 1 ? "s" : ""} didn’t save — retry before finishing`
    : gameGate.saving > 0
      ? "Saving scores…"
      : undefined;

  // The board reflects a hole only once it's confirmed: while the keypad is open
  // on the current hole (activePid set), exclude that hole from the match-state
  // computation so a tentative tap can't flash a wrong "X UP"/win before the ✓.
  const editing = activePid != null;
  const committedGross = (pid: string) => {
    const v = values[pid] ?? {};
    if (!editing) return v;
    const { [label]: _omit, ...rest } = v;
    return rest;
  };

  // Progress + completion (dead holes don't require scores).
  const holeComplete = (h: number, l: string) => requiredOn(h, l).length === 0;
  const completedHoleNumbers = units
    .map((u, i) => (holeComplete(i + 1, u.label) ? i + 1 : 0))
    .filter((n) => n > 0);
  const currentComplete = holeComplete(hole, label);
  const allHolesComplete = completedHoleNumbers.length === units.length && units.length > 0;
  const allMatchesOver = groups.every((g) => g.st.over);
  const canFinish = allMatchesOver || allHolesComplete;

  const par = unit?.par;
  const commit = (v: number) => {
    if (!activePid) return;
    onChange(activePid, label, v);
    setLastCommit({ hole, pid: activePid });
    setOverride({ hole, pid: activePid }); // pin — no auto-advance (waits for ✓)
  };
  const confirmAdvance = () => {
    const next = interactiveHere.find((p) => p.id !== activePid && valueFor(p.id, label) == null);
    setOverride(next ? { hole, pid: next.id } : null);
  };
  const clear = () => {
    if (activePid) onClear?.(activePid, label);
  };

  return (
    <div className="flex h-full flex-col" style={{ background: "var(--color-bt-base)" }}>
      {/* App bar — suppressed as a panel (#550): the shared TopNav carries
          back/title + the scorecard action. Kept for standalone routes (no bar). */}
      {!hideHeader && (
        <header
          className="flex shrink-0 items-center justify-between"
          style={{
            height: 52,
            padding: "0 12px",
            background: "var(--color-bt-nav-bg)",
            backdropFilter: "blur(14px)",
            borderBottom: "1px solid var(--color-bt-subtle-border)",
          }}
        >
          <button onClick={onBack} aria-label="Back" className="flex h-9 w-9 items-center justify-center">
            <ChevronLeft size={20} style={{ color: "var(--color-bt-text)" }} />
          </button>
          <div className="text-center">
            <div style={{ fontSize: 17, fontWeight: 600, color: "var(--color-bt-text)" }}>{gameName}</div>
            <div style={{ fontSize: 13, color: "var(--color-bt-text-dim)" }}>
              {subtitle ?? `Hole ${hole} of ${units.length}`}
            </div>
          </div>
          {/* Scorecard relocated to the hole-navigator meta line (thumb zone),
              matching stroke/rack — spacer keeps the title centered (Wave 2).
              The settings gear takes the same corner `ScoreEntryView` puts it in
              when a caller supplies `onConfig`; the spacer is the omitted case,
              so the title stays centered either way. */}
          {onConfig ? (
            <button onClick={onConfig} aria-label="Configuration" className="flex h-9 w-9 items-center justify-center">
              <Settings size={19} style={{ color: "var(--color-bt-text-dim)" }} />
            </button>
          ) : (
            <div className="h-9 w-9" />
          )}
        </header>
      )}

      {/* Unsaved-scores safety net (Connectivity Layer 1) */}
      <UnsavedScoresBanner count={errorCount} onRetry={retryAll} refusals={refusals} />
      {banner}

      {/* Match board(s) — pinned at the top, above the hole selector */}
      <div className="shrink-0" style={{ padding: "12px 12px 0" }}>
        {groups.map((g) => {
          const { m } = g;
          // Board state excludes the in-progress hole (computes on ✓, not on tap).
          const boardDecided = buildDecided(committedGross(m.a.id), committedGross(m.b.id), m.strokesA, m.strokesB, scIndex, units.length);
          const st = matchState(boardDecided, units.length, glorious);
          const winner = st.leader === "A" ? m.a : st.leader === "B" ? m.b : null;
          const loser = st.leader === "A" ? m.b : st.leader === "B" ? m.a : null;
          return (
            <div key={m.matchId} style={{ marginBottom: 8 }}>
              <MatchCard
                a={m.a}
                b={m.b}
                aPlayers={m.aPlayers}
                bPlayers={m.bPlayers}
                results={boardDecided}
                glorious={glorious}
                label={m.label}
                holeCount={units.length}
                youId={meId}
                leftColor={m.leftColor}
                rightColor={m.rightColor}
                hideFormat
                pointValue={m.pointValue}
              />

              {/* Closed-out result banner (§4) */}
              {st.over && (
                <MatchResultBanner text={matchDefeatText(winner, loser, st.margin)}>
                  {st.closed && g.isDeadHole(hole) && (
                    <button
                      onClick={() =>
                        setPlayOut((prev) => {
                          const next = new Set(prev);
                          if (next.has(m.matchId)) next.delete(m.matchId);
                          else next.add(m.matchId);
                          return next;
                        })
                      }
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: "var(--color-bt-text-dim)",
                        textDecoration: "underline",
                      }}
                    >
                      {playOut.has(m.matchId) ? "Stop" : "Play it out"}
                    </button>
                  )}
                </MatchResultBanner>
              )}
            </div>
          );
        })}
      </div>

      {/* Hole navigation — header parity with stroke/rack (Wave 2): tightened
          padding + a single meta line (Par · Yds · Hdcp) with the scorecard
          button relocated inline (thumb zone), not on the MatchCard band. */}
      <div className="flex shrink-0 items-center justify-between" style={{ padding: "10px 16px 6px" }}>
        <NavArrow dir="prev" disabled={hole <= 1} onClick={() => goHole(hole - 1)} />
        <div className="flex flex-col items-center" style={{ gap: 8, flex: 1, minWidth: 0 }}>
          {/*
            * THE SCORECARD BUTTON SITS BESIDE THE HOLE NUMBER, not on the meta
            * line below it. It is 28px tall among 13px text, so down there it
            * set that line's height on its own — the line cost 28px to show
            * "Par 3 · 152 yds · Hdcp 13". Beside a 28px numeral it costs
            * nothing, and the row it left collapses to its text.
            */}
          <div className="flex items-center justify-center" style={{ gap: 10 }}>
            <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em", color: "var(--color-bt-text)" }}>
              Hole {label}
            </div>
            {onOpenGrid && (
              <button
                type="button"
                onClick={onOpenGrid}
                aria-label="Scorecard"
                data-testid="entry-scorecard"
                className="inline-flex shrink-0 items-center justify-center rounded-md"
                style={{ width: 28, height: 28, background: "var(--color-bt-card-raised)", border: "1px solid var(--color-bt-border)" }}
              >
                <Table2 size={15} style={{ color: "var(--color-bt-accent)" }} />
              </button>
            )}
          </div>
          <div className="flex items-center justify-center" style={{ gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: "var(--color-bt-text-dim)", fontVariantNumeric: "tabular-nums" }}>
              {[
                par != null ? `Par ${par}` : null,
                unit?.yardage != null ? `${unit.yardage} yds` : null,
                unit?.strokeIndex != null ? `Hdcp ${unit.strokeIndex}` : null,
              ].filter(Boolean).join(" · ")}
            </span>
          </div>
          {/*
            * NO DOT STRIP ON MATCH PLAY. `HoleProgress` is one shared component
            * with no format branch, so this is the CALL that goes, not the
            * component — `ScoreEntryView` (stroke) and `CoursePicker` keep
            * theirs untouched.
            *
            * It is a strictly weaker duplicate here: the `MatchCard` segment bar
            * directly above already shows every hole, whether it has been
            * played, and who won it — including the missed-hole case the dots
            * exist for. Stroke play has no segment bar, which is why it keeps
            * them: there they are the only thing saying which holes are done.
            */}
        </div>
        <NavArrow dir="next" disabled={hole >= units.length} onClick={() => goHole(hole + 1)} />
      </div>

      {/* Glorious banner — announces (unlike the scorecard's quiet diamond/wash),
          shown ONLY on a glorious hole, pure config+format (no score dependency). */}
      {holeIsGlorious && (
        <div
          data-testid="glorious-entry-banner"
          style={{
            margin: "0 16px 10px",
            padding: "8px 12px",
            borderRadius: 10,
            textAlign: "center",
            background: "var(--color-bt-glorious-faint)",
            border: "1px solid var(--color-bt-glorious-border)",
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--color-bt-glorious)" }}>
            Glorious Finishing Hole · Worth Double
          </span>
        </div>
      )}

      {/* Player rows */}
      {/* Item 1: shrink-0 (no inner scroll) + the flex-1 spacer below anchors the
          keypad to the viewport bottom, matching stroke/rack. */}
      <div className="shrink-0" style={{ padding: "10px 12px 8px" }}>
        {groups.map((g) => {
          const { m } = g;
          const deadHere = g.isDeadHole(hole) && !playOut.has(m.matchId);
          return (
            <div key={m.matchId} style={{ borderRadius: 12, overflow: "hidden", border: "1px solid var(--color-bt-border)" }}>
              <PlayerRow
                group={g}
                player={m.a}
                players={m.aPlayers}
                tint={m.leftColor ?? "var(--color-bt-accent)"}
                isA
                label={label}
                hole={hole}
                active={activePid === m.a.id}
                dead={deadHere}
                valueFor={valueFor}
                onTap={() => setOverride({ hole, pid: m.a.id })}
                isMe={!!meId && m.a.id === meId}
                meId={meId}
                par={par}
                celebrate={lastCommit?.pid === m.a.id && lastCommit?.hole === hole}
                saveState={saveStatus[scoreCellKey(m.a.id, label)]}
                onRetry={() => onRetryCell?.(m.a.id, label)}
              />
              <PlayerRow
                group={g}
                player={m.b}
                players={m.bPlayers}
                tint={m.rightColor ?? "var(--color-bt-accent)"}
                isA={false}
                label={label}
                hole={hole}
                active={activePid === m.b.id}
                dead={deadHere}
                valueFor={valueFor}
                onTap={() => setOverride({ hole, pid: m.b.id })}
                isMe={!!meId && m.b.id === meId}
                meId={meId}
                par={par}
                celebrate={lastCommit?.pid === m.b.id && lastCommit?.hole === hole}
                saveState={saveStatus[scoreCellKey(m.b.id, label)]}
                onRetry={() => onRetryCell?.(m.b.id, label)}
                last
              />
            </div>
          );
        })}
        {/*
          * "Tap a new number to update" is GONE — the largest single block on a
          * screen whose keypad was falling below the fold, and it explained the
          * only thing this screen can do. `STYLE_GUIDE` calls out copy that
          * explains what people will naturally understand; a keypad under a
          * selected row is not ambiguous.
          *
          * Nothing replaces it: this was the whole affordance, not a hint
          * attached to one.
          */}
      </div>

      <div className="flex-1" />

      {/* Bottom: keypad | Next Hole | Finish */}
      {activeParticipant ? (
        <StrokeKeypad
          participantName={activeParticipant.name}
          value={valueFor(activeParticipant.id, label) ?? null}
          onCommit={commit}
          onClear={clear}
          onConfirm={confirmAdvance}
          /* THIS cell's failure, in the caption's own line — the error outranks
             knowing whose score you are typing, and the Retry comes with it
             rather than being pointed at. See `StrokeKeypad`'s note on why
             "retry above" could not survive the move.

             Same words as `UnsavedScoresBanner` for the same situation (Zach,
             2026-10-14): "not synced" with Retry while the score can still be
             sent; "wouldn't save" with NO Retry once the server has refused it
             (#1230), since retrying a refusal can never succeed. */
          error={
            saveStatus[scoreCellKey(activeParticipant.id, label)] === "error"
              ? refusals?.[scoreCellKey(activeParticipant.id, label)]
                ? { text: `${activeParticipant.name}’s score wouldn’t save` }
                : {
                    text: `${activeParticipant.name}’s score not synced`,
                    onRetry: onRetryCell ? () => onRetryCell(activeParticipant.id, label) : undefined,
                  }
              : undefined
          }
        />
      ) : canFinish ? (
        <BottomCTA
          label={finishLabel}
          icon
          onClick={() => onFinish?.()}
          disabled={gameGate.total > 0}
          subtext={finishReason ?? finishSubtext}
        />
      ) : currentComplete && hole < units.length ? (
        <BottomCTA
          label={`Hole ${units[hole]?.label ?? hole + 1} ›`}
          onClick={() => goHole(hole + 1)}
          disabled={holeGate.blocked}
          subtext={advanceReason}
        />
      ) : null}
    </div>
  );
}

function PlayerRow({
  group,
  player,
  players,
  tint,
  isA,
  label,
  hole,
  active,
  dead,
  valueFor,
  onTap,
  isMe,
  meId,
  par,
  celebrate,
  last,
  saveState,
  onRetry,
}: {
  group: {
    st: ReturnType<typeof matchState>;
    strokeHolesA: Set<number>;
    strokeHolesB: Set<number>;
    /** Per-hole W/L/H, already derived for the card's strip — the source for the
     *  hole-winner highlight below. */
    decided: DecidedHole[];
  };
  /**
   * The SIDE, which is the scoring unit — one input per side, so this row stays
   * one row for a 2v2. Its `name` is the JOINED "R & B" label built by
   * `sideParticipant`, which is a display string and NOT a person's name.
   */
  player: Participant;
  /**
   * The side's players — two for a 2v2, and the only safe input to the ladder.
   * Absent or single-entry falls back to `player.name`, which is one person's
   * name in a 1v1.
   */
  players?: SidePlayer[];
  isA: boolean;
  /** The side.s team colour — the tint `OutcomeChoiceRow` uses for a selected
   *  choice. Undefined on a standalone (non-team) game, which falls back to the
   *  accent exactly as the reference does. */
  tint: string;
  label: string;
  hole: number;
  active: boolean;
  dead: boolean;
  valueFor: (pid: string, l: string) => number | undefined;
  onTap: () => void;
  /** Whether the SIDE is the viewer — correct for a 1v1, where a side is a
   *  person. Never true for a 2v2, whose side id is a play_group id. */
  isMe?: boolean;
  /** The viewer's user id, so a 2v2 can ask the question PER PLAYER — the only
   *  form in which it has an answer for doubles. */
  meId?: string | null;
  par?: number;
  celebrate?: boolean;
  last?: boolean;
  saveState?: CellSaveState;
  onRetry?: () => void;
}) {
  // Same predicate the match card and the scorecard already branch on, so the
  // three surfaces agree on what "a side with two people in it" means.
  const stacked = !!(players && players.length > 1);
  /**
   * PARITY ITEM 5 — did THIS side win the hole on screen?
   *
   * Outcome entry tells you who won the hole: you tap a side and it lights up in
   * the team colour. Score entry derives exactly the same fact from the strokes
   * you just typed — `decided` already holds it, and the card's strip above is
   * already drawing it — and said nothing.
   *
   * The HOLE, not the match. The reference highlights the recorded outcome for
   * the hole you are standing on, not the overall leader, so this matches on the
   * same unit. A halved hole lights neither side, which is honest: score entry
   * has no "Halved" row to select, and colouring both would invent agreement
   * where the format has a third state.
   */
  const holeResult = group.decided.find((d) => d.hole === hole)?.result;
  const wonHole = isA ? holeResult === "W" : holeResult === "L";
  const v = valueFor(player.id, label);
  const stroked = (isA ? group.strokeHolesA : group.strokeHolesB).has(hole);

  // Score entry only cares about THIS hole — never the match state. Awaiting a
  // score until one is entered; then the golf word for the GROSS, and on a
  // stroke hole the bold NET word (what counts): "Bogey · net Par".
  let subtitle: React.ReactNode = "Awaiting score";
  if (v != null && par != null) {
    // Gross and net are named independently, and either can be unnamed (past
    // ±3) — omit that half rather than printing a bucket's word for it.
    const gw = golfWord(v, par);
    const nw = golfWord(v - 1, par);
    subtitle = stroked && nw ? (
      <>
        {gw ? `${gw} · ` : ""}net <span style={{ fontWeight: 700, color: "var(--color-bt-text)" }}>{nw}</span>
      </>
    ) : (
      gw ?? (stroked ? `Gross ${v} · net ${v - 1}` : "")
    );
  } else if (v != null) {
    subtitle = stroked ? `Gross ${v} · net ${v - 1}` : "";
  }

  return (
    // role=button (not <button>) so the per-cell Retry button can nest without
    // invalid button-in-button markup.
    <div
      role="button"
      tabIndex={dead ? -1 : 0}
      aria-disabled={dead}
      onClick={dead ? undefined : onTap}
      className="flex w-full items-center gap-3 text-left"
      style={{
        // minHeight, not a fixed height — a 2v2 stacks two names above the score
        // subtitle and must grow to fit them, exactly as the scorecard's lead
        // rows and the match card's 2v2 branch already do. A 1v1 is unchanged at
        // 62, since minHeight and height agree when there is one line.
        minHeight: 62,
        // UNCONDITIONAL vertical padding. `minHeight` let the row grow but the
        // padding did not grow with it, so a 2v2's names sat against the top
        // edge and the score subtitle against the bottom. The 1v1 was tight too
        // — only visibly so once a 2v2 stood beside it — which is why this is
        // not conditioned on `stacked`.
        padding: "10px 14px 10px 11px",
        cursor: dead ? "default" : "pointer",
        opacity: dead ? 0.55 : 1,
        /**
         * The hole-winner tint, REUSED from `OutcomeChoiceRow` — the same
         * `color-mix(in srgb, <tint> 14%, transparent)` its selected choice uses,
         * so the two entry paths say "this side won the hole" in one visual
         * language.
         *
         * The reference's `1.5px solid <tint>` border is NOT reused, and that is
         * the one thing that could not be: these rows sit inside a rounded,
         * bordered container and separate from each other with `borderTop`, so a
         * full ring per row would double the container's edge and box every row
         * individually. The tint goes in the border slot this row already has —
         * the 3px left rule — which is the same colour saying the same thing in
         * the idiom the surface already speaks.
         *
         * ACTIVE still owns the left rule when both apply: it is transient focus
         * ("you are editing this cell") and must not be masked by a result that
         * will still be there after the focus moves.
         */
        background: wonHole
          ? `color-mix(in srgb, ${tint} 14%, transparent)`
          : active
            ? "var(--color-bt-accent-faint)"
            : "var(--color-bt-card)",
        borderTop: last ? "1px solid var(--color-bt-subtle-border)" : undefined,
        borderLeft: `3px solid ${active ? "var(--color-bt-accent)" : wonHole ? tint : "transparent"}`,
      }}
    >
      {/* A 2v2's avatars are PER PLAYER and live inside the name block, one
          beside each name — so this side-level avatar renders for a 1v1 only.
          It keeps `avatarIcon`, which a 1v1 side has and a `SidePlayer` does
          not; the per-player chips use the §11 team-colored initial, matching
          `PlayerChip` everywhere else. */}
      {!stacked && (
        <Avatar name={player.name} avatarIcon={player.avatarIcon} teamColor={player.color} sizePx={34} />
      )}
      {/*
        * THE SAME LADDER, one level deeper — this is the same bug as the match
        * card, not a second one. A long name here wrapped to two lines and
        * pushed the score subtitle ("Double — net Bogey") into the bottom edge
        * of the row.
        *
        * `minWidth: 0` on the wrapper is what lets the name shrink rather than
        * force the row wider; the ladder is what keeps it on ONE line so the
        * subtitle below it never moves. The score line keeps its space because
        * the name above it can no longer take two.
        */}
      <div className="min-w-0 flex-1">
        {stacked ? (
          /**
           * PER PLAYER, and this is the bug that made the rule non-negotiable.
           *
           * This row used to ladder `player.name` — which for a 2v2 is the
           * JOINED side label. `initialSurname` takes the first token's initial
           * and the LAST token, so "JD Shumpert & Tyler Larson" came out as
           * "J. Larson" and "Matt Facchine & Fake Grether" as "M. Grether":
           * one player's initial welded to the other's surname, naming a person
           * who does not exist, on the surface whose whole job is telling the
           * two sides apart.
           *
           * That is strictly worse than the truncation the ladder exists to
           * prevent — a clipped name is visibly incomplete, while a fabricated
           * one reads as correct. The abbreviation is only ever valid applied to
           * ONE person's name, so the array is the input and the joined label is
           * never fitted.
           */
          /**
           * ONE AVATAR PER NAME, the `PlayerChip` treatment: the team-colored
           * §11 initial beside its own name, at the same 30-against-15 size
           * relationship the chip uses everywhere else. `PlayerChip` itself is
           * not reused — it carries a card background, a border and a fixed
           * 44px height, which would put boxed chips inside a row that already
           * has its own surface. What transfers is the treatment, not the box.
           *
           * The side-level avatar this replaces was the same defect as the
           * joined name: one player's disk standing for both.
           */
          <div className="flex flex-col" style={{ gap: 4 }}>
            {players!.map((p) => {
              const fit = fitName(p.name, ENTRY_NAME_CAPACITY_EM);
              // Per PLAYER, not per side: `isMe` compares the SIDE id, which for
              // a 2v2 is a play_group id and can never equal a user id — so a
              // doubles player never saw "(you)" on their own row.
              const isMine = !!meId && p.id === meId;
              return (
                <div key={p.id} className="flex min-w-0 items-center" style={{ gap: 8 }}>
                  <Avatar name={p.name} teamColor={p.teamColor} sizePx={30} />
                  <div className="min-w-0 flex-1">
                    <span
                      className="block truncate"
                      data-name-step={fit.step}
                      style={{ fontSize: "clamp(15px, 4.5vw, 17px)", fontWeight: 500, color: "var(--color-bt-text)", lineHeight: 1.3 }}
                    >
                      {fit.text}
                      {isMine && <span style={{ color: "var(--color-bt-text-dim)", fontWeight: 400 }}> (you)</span>}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          (() => {
            const fit = fitName(player.name, ENTRY_NAME_CAPACITY_EM);
            return (
              <span
                className="block truncate"
                data-name-step={fit.step}
                style={{ fontSize: "clamp(15px, 4.5vw, 17px)", fontWeight: 500, color: "var(--color-bt-text)" }}
              >
                {fit.text}
                {isMe && <span style={{ color: "var(--color-bt-text-dim)", fontWeight: 400 }}> (you)</span>}
              </span>
            );
          })()
        )}
        {/* The subtitle is per SIDE — one score, so one golf word — and stays
            one line. Indented to the names' left edge when stacked (avatar 30 +
            gap 8), or it would sit flush under the avatars instead. */}
        <div style={{ fontSize: 13, color: "var(--color-bt-text-dim)", paddingLeft: stacked ? 38 : 0 }}>{subtitle}</div>
      </div>
      <ScoreSaveBadge state={saveState} onRetry={onRetry} />
      <MatchScoreCell value={v} active={active} stroked={stroked} par={par} celebrate={celebrate} />
    </div>
  );
}

function MatchScoreCell({
  value,
  active,
  stroked,
  par,
  celebrate,
}: {
  value: number | undefined;
  active: boolean;
  stroked: boolean;
  par?: number;
  celebrate?: boolean;
}) {
  const base: React.CSSProperties = {
    position: "relative",
    width: 52,
    height: 46,
    borderRadius: 10,
    flexShrink: 0,
  };
  const pip = stroked ? <StrokePip /> : null;
  // Committed (not being edited) + par known → color the GROSS with the golf
  // shape; the stroke pip stays in the corner (net is stated in the subtitle).
  if (!active && value != null && par != null) {
    return (
      <span className="flex items-center justify-center" style={{ ...base }}>
        <GolfChip value={value} par={par} size={42} fontSize={22} celebrate={celebrate} />
        {pip}
      </span>
    );
  }
  if (active && value == null) {
    return (
      <span
        className="flex items-center justify-center"
        style={{
          ...base,
          border: "2px solid var(--color-bt-accent)",
          boxShadow: "0 0 0 3px rgba(45,212,191,0.12)",
          color: "var(--color-bt-accent)",
          fontSize: 24,
        }}
      >
        +{pip}
      </span>
    );
  }
  if (value != null) {
    return (
      <span
        className="flex items-center justify-center"
        style={{
          ...base,
          border: active ? "2px solid var(--color-bt-accent)" : "1px solid var(--color-bt-border)",
          background: "var(--color-bt-card-raised)",
          color: "var(--color-bt-text)",
          fontSize: 26,
          fontWeight: 700,
        }}
      >
        {value}
        {pip}
      </span>
    );
  }
  return (
    <span
      className="flex items-center justify-center"
      style={{
        ...base,
        border: "1.5px dashed var(--color-bt-border)",
        color: "var(--color-bt-border)",
        fontSize: 24,
      }}
    >
      +{pip}
    </span>
  );
}

function StrokePip() {
  return (
    <span
      style={{
        position: "absolute",
        top: -3,
        right: -3,
        width: 8,
        height: 8,
        borderRadius: "50%",
        background: "var(--color-bt-warning)",
        boxShadow: "0 0 0 1.5px var(--color-bt-base)",
      }}
    />
  );
}
