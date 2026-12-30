import { cellKey, heldIn, resetAt, sameEntry, withEntries, type EntryKind, type EntryValue, type Held, type PhoneClock } from "./entryOrder";
import { gameLockState } from "./gameLifecycle";
import type { PlayedGame } from "./playedGame";
import { isTerminalRefusal, refusalMessage } from "./terminalRefusal";
import { SCORE_REFUSAL_WORD } from "./vocabulary";

/**
 * Getting one game's entries from this phone to the server (P1-28): scores, hole winners and skins, set or cleared.
 *
 *   - A tap gets its time once. Every resend, by backoff, Retry, reconnecting or reopening the app, sends that time.
 *   - It is kept on the phone from the tap until the server answers for it, a clear like a score.
 *   - Only the answer to a cell's latest entry settles the cell. An older one's says nothing about the newer.
 *   - The answer is what the cell holds now, which may be someone else's newer entry. That is what is shown.
 *   - An entry that got there late and lost to someone else's newer one is told (`Replaced`). One that was saved and is
 *     changed later isn't: the sheet just shows the new one.
 *   - One refused because the game had closed is told too (`TooLate`), and isn't shown: the result was made without it.
 *
 * `src/hooks/useEntrySaver.ts` is the React side.
 */

export interface EntryCell {
  kind: EntryKind;
  /** A player's id or a group's, a match's, or a skins group's. */
  unitId: string;
  label: string;
  /** Whose score it is. Only a score needs it. */
  owner?: "player" | "group";
}
export interface Entry extends EntryCell {
  value: EntryValue | null;
  at: number;
  /** Sent from outside its game and not taken. Kept for the sheet to send again and say why. */
  answered?: boolean;
}
interface ClockAhead {
  saved: false;
  reason: "clockAhead";
  serverTime: string;
}
export type EntryAnswer = { saved: true; value: EntryValue | null; at: string } | ClockAhead;
export type ResetAnswer = { saved: true } | ClockAhead;

interface Pending {
  entry: Entry;
  state: "saving" | "error";
  /** Why the server will never take it, in its own words. */
  refusal: string | null;
  corrections: number;
}

/** What this person entered that reached the server late, and the newer entry of someone else's that it lost to. */
export interface Replaced extends EntryCell {
  key: string;
  was: EntryValue;
  /** Null: cleared. */
  now: EntryValue | null;
  /** Who entered it, by name. Null: not known. */
  by: string | null;
  at: number;
}

/** What this person entered that the game closed without (P3-19). */
export interface TooLate extends EntryCell {
  key: string;
  /** Null: they cleared it. */
  value: EntryValue | null;
}

export interface EntrySaverOptions {
  gameId: string;
  /** Whose entries these are. What is kept on a shared phone is never sent as someone else's. */
  accountId: string;
  clock: PhoneClock;
  /** `enteredAt` is ISO. Throws when it can't tell whether it was saved, or was refused. */
  send: (entry: Entry, enteredAt: string) => Promise<EntryAnswer>;
  sendReset: (enteredAt: string) => Promise<ResetAnswer>;
  /** Who entered what a cell holds now. Null when there is nothing to tell: the same person did, or the game was reset. */
  whoEntered: (cell: EntryCell) => Promise<{ name: string | null } | null>;
  /** `localStorage`, or null where there is none. */
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  wait?: (ms: number) => Promise<void>;
  /**
   * Sending what waits for a game that isn't open (#1831). There is nobody to tell, so an entry that is refused or has
   * lost to a newer one stays on the phone, and its sheet sends it again and says so.
   */
  background?: boolean;
}

/** What a screen needs to know about the entries that aren't saved, by `cellKey`. */
export interface Unsaved {
  status: Record<string, "saving" | "error">;
  refusals: Record<string, string>;
  /** What was replaced and not answered yet, oldest first. */
  replaced: Replaced[];
  /** How many of them were answered since the first. */
  answered: number;
  /** Refused because the game is finished, until it's opened again. */
  tooLate: TooLate[];
}

export const NOTHING_UNSAVED: Unsaved = { status: {}, refusals: {}, replaced: [], answered: 0, tooLate: [] };

const RETRIES = 4;
const backoff = (tries: number) => 500 * 2 ** tries;
const iso = (at: number) => new Date(at).toISOString();
const storeKeys = (accountId: string) => `pmdf.entries.v2:${accountId}:`;
const storeKey = (accountId: string, gameId: string) => storeKeys(accountId) + gameId;

type Kept = Pick<Storage, "length" | "key" | "getItem">;
/** This login's kept entries, game by game. */
function keptOnPhone(accountId: string, storage: Kept): { gameId: string; entries: Entry[] }[] {
  const games: { gameId: string; entries: Entry[] }[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(storeKeys(accountId))) continue;
    try {
      games.push({ gameId: key.slice(storeKeys(accountId).length), entries: Object.values(JSON.parse(storage.getItem(key) ?? "{}") as Record<string, Entry>) });
    } catch {}
  }
  return games;
}
/** How many of this login's entries are still only on this phone, in every game. */
export const unsavedOnPhone = (accountId: string, storage: Kept): number =>
  keptOnPhone(accountId, storage).reduce((n, g) => n + g.entries.length, 0);
/** The games with entries waiting to be sent. */
export const gamesWaiting = (accountId: string, storage: Kept): string[] =>
  keptOnPhone(accountId, storage).filter((g) => g.entries.length).map((g) => g.gameId);

/** A game that can't be seen any more: what was kept for it is never sent, not even if it comes back. */
export function dropUnsent(accountId: string, gameId: string, storage: Pick<Storage, "removeItem">): void {
  storage.removeItem(storeKey(accountId, gameId));
  phoneChanged();
}

// ── what Home puts on top of the server's scores (#1832) ──
/** How long a saved entry is still put on top: long enough for a read that left before it was saved. */
const JUST_SAVED_MS = 10_000;
const justSaved = new Map<string, Map<string, Held & { until: number }>>();
const onPhone = new Set<() => void>();
let changes = 0;
const phoneChanged = () => {
  changes++;
  for (const l of onPhone) l();
};
export const watchPhone = (listener: () => void) => {
  onPhone.add(listener);
  return () => void onPhone.delete(listener);
};
export const phoneChanges = () => changes;
/** This phone's own entries for a game that the server's copy of it may not have yet. */
export function onThisPhone(accountId: string, gameId: string, storage: Pick<Storage, "getItem">): Held[] {
  const key = storeKey(accountId, gameId);
  const saved = [...(justSaved.get(key)?.values() ?? [])].filter((h) => h.until > Date.now());
  try {
    const waiting = Object.values(JSON.parse(storage.getItem(key) ?? "{}") as Record<string, Entry>);
    return [...saved, ...waiting.filter((e) => !e.answered)];
  } catch {
    return saved;
  }
}

/** The procedures an entry goes through, as the browser's tRPC client has them. */
export interface EntryApi {
  setScore: Call<{ value: number } & ScoreCell>;
  clearScore: Call<ScoreCell>;
  setHole: Call<{ result: HoleResult; matchId: string; hole: number }>;
  clearHole: Call<{ matchId: string; hole: number }>;
  setSkin: Call<SkinResult & { groupId: string; hole: number }>;
  clearSkin: Call<{ groupId: string; hole: number }>;
}
type Call<I> = { mutate: (input: I & { gameId: string; enteredAt: string }) => Promise<EntryAnswer> };
type ScoreCell = { label: string; playerId?: string; groupId?: string };
type HoleResult = PlayedGame["holes"][number]["result"];
type SkinResult = { result: "won" | "tied"; winnerId: string | null };

export function sendEntry(play: EntryApi, gameId: string, { kind, unitId, label, owner, value }: Entry, enteredAt: string): Promise<EntryAnswer> {
  if (kind === "score") {
    const cell = { gameId, enteredAt, label, ...(owner === "group" ? { groupId: unitId } : { playerId: unitId }) };
    return value === null ? play.clearScore.mutate(cell) : play.setScore.mutate({ ...cell, value: value as number });
  }
  if (kind === "hole") {
    const cell = { gameId, enteredAt, matchId: unitId, hole: Number(label) };
    return value === null ? play.clearHole.mutate(cell) : play.setHole.mutate({ ...cell, result: value as HoleResult });
  }
  const cell = { gameId, enteredAt, groupId: unitId, hole: Number(label) };
  return value === null ? play.clearSkin.mutate(cell) : play.setSkin.mutate({ ...cell, ...(value as SkinResult) });
}

export type EntrySaver = ReturnType<typeof createEntrySaver>;

export function createEntrySaver({ gameId, accountId, clock, send, sendReset, whoEntered, storage, background = false, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }: EntrySaverOptions) {
  const kept = storeKey(accountId, gameId);
  const pending = new Map<string, Pending>();
  /** Answered, and maybe not in the copy of the game on screen yet. */
  const settled = new Map<string, Held>();
  const replaced = new Map<string, Replaced & { told: boolean }>();
  const tooLate = new Map<string, Entry>();
  let answered = 0;
  let game: PlayedGame | null = null;
  let resetDone = -Infinity;
  /** A reset nobody answered. Asked for again, it is the same reset. */
  let resetUnsure: number | null = null;
  let run = 0; // 0 while stopped; a backoff from an earlier run ends itself
  let runs = 0;
  let unsaved: Unsaved = NOTHING_UNSAVED;
  const listeners = new Set<() => void>();

  const changed = () => {
    const told = [...replaced.values()].filter((r) => r.told).sort((a, b) => a.at - b.at);
    if (!told.length) answered = 0;
    unsaved = { status: {}, refusals: {}, replaced: told, answered, tooLate: [...tooLate].map(([key, { kind, unitId, label, value }]) => ({ key, kind, unitId, label, value })) };
    for (const [key, p] of pending) {
      unsaved.status[key] = p.state;
      if (p.refusal) unsaved.refusals[key] = p.refusal;
    }
    for (const l of listeners) l();
  };

  // ── the copy kept on the phone; a full or missing store never stops a score ──
  const stored = (): Record<string, Entry> => {
    try {
      const all = JSON.parse(storage?.getItem(kept) ?? "{}") as Record<string, Entry>;
      return Object.fromEntries(Object.entries(all).filter(([key, e]) => Number.isFinite(e?.at) && cellKey(e) === key));
    } catch {
      return {};
    }
  };
  const store = (change: (all: Record<string, Entry>) => void) => {
    try {
      const all = stored();
      change(all);
      if (Object.keys(all).length) storage?.setItem(kept, JSON.stringify(all));
      else storage?.removeItem(kept);
    } catch {}
    phoneChanged();
  };
  const keep = (e: Entry) => store((all) => void (all[cellKey(e)] = e));
  /** Never a newer entry's copy, which another tab may have made. */
  const drop = (e: Entry) => store((all) => void (all[cellKey(e)]?.at === e.at && delete all[cellKey(e)]));
  const putBy = (e: Entry) => store((all) => void (all[cellKey(e)]?.at === e.at && (all[cellKey(e)].answered = true)));

  /** The newest thing this phone knows of a cell. */
  const latest = (key: string) =>
    Math.max(game ? (heldIn(game).get(key)?.at ?? -Infinity) : -Infinity, game ? resetAt(game) : -Infinity, resetDone, settled.get(key)?.at ?? -Infinity);

  /** The server's answer to an entry, which may be a newer one: someone else's is told, once it's known whose it is. */
  function compare(entry: Entry, held: { value: EntryValue | null; at: number }) {
    if (entry.value === null || sameEntry(held.value, entry.value)) return;
    const key = cellKey(entry);
    const { kind, unitId, label, owner } = entry;
    const r = { key, kind, unitId, label, owner, was: entry.value, now: held.value, by: null as string | null, at: held.at, told: false };
    replaced.set(key, r);
    void whoEntered(entry).catch(() => ({ name: null })).then((who) => {
      if (replaced.get(key) !== r) return;
      if (who) Object.assign(r, { by: who.name, told: true });
      else replaced.delete(key);
      changed();
    });
  }
  /** Nothing is told of a game that's finished, of a player who left it, or once a cell has a newer entry or was reset. */
  function forget(held: Map<string, Held>, reset: number) {
    const finished = game!.status === "complete" && !game!.correctionsOpen;
    const units = new Set([...game!.players, ...game!.groups, ...game!.matches].map((u) => u.id));
    const over = ({ unitId, at }: { unitId: string; at: number }) => finished || !units.has(unitId) || reset >= at;
    const before = replaced.size;
    for (const [key, r] of replaced) if (over(r) || (held.get(key)?.at ?? -Infinity) > r.at) replaced.delete(key);
    if (replaced.size < before) changed();
  }

  /**
   * What was entered by `reset` is gone, whatever became of it on the way: the game was reset, or a correction was
   * canceled (P3-16). It isn't sent again, and nothing is said about it.
   */
  function dropOlder(reset: number) {
    const before = pending.size + tooLate.size;
    for (const [key, p] of pending) {
      if (p.entry.at > reset) continue;
      pending.delete(key);
      drop(p.entry);
    }
    for (const [key, entry] of tooLate) if (entry.at <= reset) tooLate.delete(key);
    if (pending.size + tooLate.size < before) changed();
  }

  function place(entry: Entry, corrections = 0) {
    const p: Pending = { entry, state: "saving", refusal: null, corrections };
    pending.set(cellKey(entry), p);
    keep(entry);
    void deliver(p);
  }

  async function deliver(p: Pending) {
    const mine = run;
    const key = cellKey(p.entry);
    const current = () => pending.get(key) === p;
    for (let tries = 0; ; tries++) {
      let answer: EntryAnswer;
      try {
        answer = await send(p.entry, iso(p.entry.at));
      } catch (error) {
        if (!current()) return;
        if (isTerminalRefusal(error)) {
          (background ? putBy : drop)(p.entry);
          const refusal = refusalMessage(error) ?? "";
          if (refusal === SCORE_REFUSAL_WORD.finished && !background) {
            pending.delete(key);
            tooLate.set(key, p.entry);
          } else Object.assign(p, { state: "error", refusal });
          return changed();
        }
        if (tries === RETRIES) {
          p.state = "error";
          return changed();
        }
        await wait(backoff(tries));
        if (!current() || mine !== run) return;
        continue;
      }
      if (!answer.saved) {
        if (mine !== run) return; // stopped: whoever starts next sends it again
        if (!current()) return clock.sync(answer.serverTime);
        clock.correct(answer.serverTime);
        return restamp(p);
      }
      if (!current()) return;
      pending.delete(key);
      const held = { ...p.entry, value: answer.value, at: Date.parse(answer.at), said: answer.at };
      settled.set(key, held);
      justSaved.set(kept, (justSaved.get(kept) ?? new Map()).set(key, { ...held, until: Date.now() + JUST_SAVED_MS }));
      const lost = p.entry.value !== null && !sameEntry(held.value, p.entry.value);
      (background && lost ? putBy : drop)(p.entry);
      if (!background) compare(p.entry, held);
      return changed();
    }
  }

  /** This phone's clock was ahead. Every entry it stamped with a time still to come gets a new one, in the same order. */
  function restamp(refused?: Pending) {
    if (refused?.corrections === RETRIES) {
      refused.state = "error";
      return changed();
    }
    const now = clock.now();
    const wrong = [...pending.values()].filter((p) => p === refused || (p.entry.at > now && !p.refusal)).sort((a, b) => a.entry.at - b.entry.at);
    for (const p of wrong) place({ ...p.entry, at: clock.stamp(latest(cellKey(p.entry))) }, p.corrections + 1);
    changed();
  }

  const resend = (p: Pending) => {
    Object.assign(p, { state: "saving", refusal: null });
    void deliver(p);
  };

  return {
    /** The game as the server last said it is. Call it with each new copy. */
    see(next: PlayedGame & { serverTime?: string }) {
      const opened = game && gameLockState(game).isLocked && !gameLockState(next).isLocked;
      game = next;
      if (opened && tooLate.size) {
        tooLate.clear();
        changed();
      }
      if (next.serverTime) clock.sync(next.serverTime);
      const held = heldIn(next);
      const reset = resetAt(next);
      for (const [key, s] of settled) if (s.at <= Math.max(reset, held.get(key)?.at ?? -Infinity)) settled.delete(key);
      if (resetUnsure !== null && reset >= resetUnsure) resetUnsure = null;
      forget(held, reset);
      dropOlder(reset);
    },
    /** The game with this phone's own entries on it. A finished one's result was made without what isn't saved. */
    show: <G extends PlayedGame>(g: G): G => withEntries(g, [...settled.values(), ...(gameLockState(g).isLocked ? [] : [...pending.values()].map((p) => p.entry))], resetDone),

    /** A tap: the one place an entry gets its time. A null value clears the cell. */
    enter(cell: EntryCell, value: EntryValue | null) {
      const key = cellKey(cell);
      replaced.delete(key);
      tooLate.delete(key);
      place({ ...cell, value, at: clock.stamp(Math.max(latest(key), pending.get(key)?.entry.at ?? -Infinity)) });
      changed();
    },
    /** The newer score stays. */
    keepNewer(key: string) {
      if (replaced.delete(key)) answered++;
      changed();
    },
    /** The replaced one again, as a new entry. */
    useOlder(key: string) {
      const r = replaced.get(key);
      if (!r) return;
      answered++;
      this.enter({ kind: r.kind, unitId: r.unitId, label: r.label, owner: r.owner }, r.was);
    },
    /** The sheet was left: what wasn't answered isn't asked again. */
    leave() {
      replaced.clear();
      changed();
    },
    retry(key: string) {
      const p = pending.get(key);
      if (p?.state !== "error") return;
      resend(p);
      changed();
    },
    /** The network may be back. What the server refused stays refused. */
    retryAll() {
      const failed = [...pending.values()].filter((p) => p.state === "error" && p.refusal === null);
      failed.forEach(resend);
      if (failed.length) changed();
    },
    /** Waits until everything entered has its answer, what failed before included. Whether all of it is saved. */
    allSaved(): Promise<boolean> {
      this.retryAll();
      const late = tooLate.size;
      return new Promise((done) => {
        const look = () => {
          if ([...pending.values()].some((p) => p.state === "saving")) return;
          listeners.delete(look);
          done(!pending.size && tooLate.size <= late);
        };
        listeners.add(look);
        look();
      });
    },

    /** The correction these were typed in was canceled: what hasn't been sent never is. */
    forgetAll() {
      for (const { entry } of pending.values()) drop(entry);
      pending.clear();
      settled.clear();
      replaced.clear();
      tooLate.clear();
      justSaved.delete(kept);
      phoneChanged();
      changed();
    },

    /** Stamped later than everything on this screen. Throws if it was refused, or nobody answered. */
    async reset() {
      const newest = () => {
        const times = [...(game ? heldIn(game).values() : []), ...settled.values(), ...[...pending.values()].map((p) => p.entry)].map((h) => h.at);
        return times.reduce((a, b) => Math.max(a, b), Math.max(game ? resetAt(game) : -Infinity, resetDone));
      };
      let at = (resetUnsure ??= clock.stamp(newest()));
      for (let tries = 0; ; tries++) {
        try {
          const answer = await sendReset(iso(at));
          if (answer.saved) break;
          clock.correct(answer.serverTime);
          restamp();
          at = resetUnsure = clock.stamp(newest());
          if (tries >= RETRIES) throw new Error("the clock is still ahead");
        } catch (error) {
          if (isTerminalRefusal(error) || (error as { data?: { code?: string } })?.data?.code === "CONFLICT") resetUnsure = null;
          if (resetUnsure === null || tries >= RETRIES) throw error;
          await wait(backoff(tries));
        }
      }
      resetUnsure = null;
      resetDone = Math.max(resetDone, at);
      for (const [key, p] of pending) {
        if (p.entry.at > at) continue;
        pending.delete(key);
        drop(p.entry);
      }
      for (const [key, s] of settled) if (s.at <= at) settled.delete(key);
      justSaved.delete(kept);
      phoneChanged();
      for (const [key, r] of replaced) if (r.at <= at) replaced.delete(key);
      changed();
    },

    /** Sends what an earlier visit left unsaved, with the times it had. */
    start() {
      run = ++runs;
      const reset = game ? resetAt(game) : -Infinity;
      for (const entry of Object.values(stored())) if (entry.at <= reset) drop(entry);
      const unsent = new Map([...pending].filter(([, p]) => p.refusal === null).map(([key, p]) => [key, p.entry]));
      for (const [key, entry] of Object.entries(stored())) if (!(unsent.get(key)?.at ?? pending.get(key)?.entry.at)) unsent.set(key, entry);
      for (const [key, entry] of unsent) {
        const p: Pending = { entry, state: "saving", refusal: null, corrections: 0 };
        pending.set(key, p);
        void deliver(p);
      }
      if (pending.size) changed();
    },
    stop() {
      run = 0;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    unsaved: () => unsaved,
  };
}
