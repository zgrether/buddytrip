import type { ClearedCell, PlayedGame } from "./playedGame";

/**
 * Which of two entries for a cell is the newer, on the phone (P1-28). The database decides what is stored
 * (migration 010); these are the same rules for what a phone shows and the time it gives a tap. No React in it.
 *
 * A cell is one box a person fills in: a score, the winner of a match's hole, or a skin. Emptying it is an entry too,
 * and a reset empties every cell entered before it.
 */

export type EntryKind = "score" | "hole" | "skin";
export type EntryValue = number | PlayedGame["holes"][number]["result"] | { result: "won" | "tied"; winnerId: string | null };
/** The same score, winner or skin. */
export const sameEntry = (a: EntryValue | null | undefined, b: EntryValue | null | undefined): boolean =>
  a && b && typeof a === "object" && typeof b === "object" ? a.result === b.result && a.winnerId === b.winnerId : (a ?? null) === (b ?? null);
export interface Held {
  kind: EntryKind;
  unitId: string;
  label: string;
  /** Null: cleared. */
  value: EntryValue | null;
  /** Milliseconds, by the server's clock. */
  at: number;
  /** The same time as the server wrote it, which is finer. */
  said?: string;
}

/** The part of a game people enter. */
export type Entered = Pick<PlayedGame, "scores" | "holes" | "skins" | "clears">;

export const cellKey = (c: { kind: EntryKind; unitId: string; label: string }) => `${c.kind}|${c.unitId}|${c.label}`;
/** An entry whose time isn't known is older than any other. */
export const timeOf = (at: string | undefined) => (at ? Date.parse(at) : -Infinity);

/** When the whole game was last reset. What was entered by then is gone, however late word of it arrives. */
export const resetAt = (game: Pick<PlayedGame, "clears">) =>
  Math.max(-Infinity, ...(game.clears ?? []).filter((c) => c.kind === null).map((c) => timeOf(c.at)));

/** What the server said each cell holds, cleared ones included. */
export function heldIn(game: Entered): Map<string, Held> {
  const held = new Map<string, Held>();
  const add = (h: Held) => {
    const known = held.get(cellKey(h));
    if (!known || h.at >= known.at) held.set(cellKey(h), h);
  };
  for (const c of game.clears ?? []) if (c.kind) add({ kind: c.kind, unitId: c.unitId, label: c.label, value: null, at: timeOf(c.at), said: c.at });
  for (const s of game.scores) add({ kind: "score", unitId: s.unitId, label: s.label, value: s.value, at: timeOf(s.at), said: s.at });
  for (const h of game.holes) add({ kind: "hole", unitId: h.matchId, label: String(h.hole), value: h.result, at: timeOf(h.at), said: h.at });
  for (const s of game.skins) add({ kind: "skin", unitId: s.groupId, label: String(s.hole), value: { result: s.result, winnerId: s.winnerId }, at: timeOf(s.at), said: s.at });
  return held;
}

/** The game with these entries on top, each only where it is the newest, and nothing from before `reset`. */
export function withEntries<G extends Entered>(game: G, entries: Iterable<Held>, reset = -Infinity): G {
  const over = [...entries];
  if (over.length === 0 && reset <= resetAt(game)) return game;
  const since = Math.max(reset, resetAt(game));
  const survives = (at: number, by: number) => by === -Infinity || at > by;
  const held = new Map([...heldIn(game)].filter(([, h]) => survives(h.at, reset)));
  for (const e of over) {
    if (survives(e.at, since) && e.at >= (held.get(cellKey(e))?.at ?? -Infinity)) held.set(cellKey(e), e);
  }
  const next = { ...game, scores: [] as PlayedGame["scores"], holes: [] as PlayedGame["holes"], skins: [] as PlayedGame["skins"], clears: [] as ClearedCell[] };
  if (reset > resetAt(game)) next.clears.push({ kind: null, at: new Date(reset).toISOString() });
  else next.clears.push(...(game.clears ?? []).filter((c) => c.kind === null));
  for (const { kind, unitId, label, value, at: ms, said } of held.values()) {
    const at = said ?? (ms === -Infinity ? undefined : new Date(ms).toISOString());
    if (value === null) next.clears.push({ kind, unitId, label, at: at ?? new Date(0).toISOString() });
    else if (kind === "score") next.scores.push({ unitId, label, value: value as number, at });
    else if (kind === "hole") next.holes.push({ matchId: unitId, hole: Number(label), result: value as PlayedGame["holes"][number]["result"], at });
    else next.skins.push({ groupId: unitId, hole: Number(label), ...(value as { result: "won" | "tied"; winnerId: string | null }), at });
  }
  return next;
}

export interface PhoneClock {
  /** The server's time now, as near as this phone knows it. */
  now(): number;
  /** The server's time, from an answer that just arrived. An older answer says nothing new. */
  sync(serverTime: string): void;
  /** The server refused a time as ahead of its own: believe it, and forget the times given out by the wrong clock. */
  correct(serverTime: string): void;
  /** A new tap's time: later than `after`, and than any time given out before. */
  stamp(after?: number): number;
}

export function createPhoneClock(phoneNow: () => number = Date.now): PhoneClock {
  let ahead = 0; // how far the server is ahead of this phone
  let heard = -Infinity;
  let last = -Infinity;
  const clock: PhoneClock = {
    now: () => phoneNow() + ahead,
    sync(serverTime) {
      const t = Date.parse(serverTime);
      if (!(t > heard)) return;
      heard = t;
      ahead = t - phoneNow();
    },
    correct(serverTime) {
      heard = Date.parse(serverTime);
      ahead = heard - phoneNow();
      last = -Infinity;
    },
    stamp: (after = -Infinity) => (last = Math.max(Math.floor(clock.now()), last + 1, after + 1)),
  };
  return clock;
}
