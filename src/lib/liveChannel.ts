import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { isDeadChannel } from "./realtimeChannelStatus";
import { getRealtimeClient } from "./supabase";

/**
 * Listening to the database (D26, P1-33; section 9 of the spec). The database is the only sender: a trigger says
 * what changed on one of four private topics, and row level security says who may join it.
 *
 * Everything on a screen that cares about one thing shares one channel for it: the first listener joins, the last
 * one to leave closes it.
 */

export const LIVE_SCOPES = ["game", "competition", "crew", "account"] as const;
export type LiveScope = (typeof LIVE_SCOPES)[number];
/** The database's side of this is `private.can_listen` and the triggers that send. */
export const liveTopic = (scope: LiveScope, id: string) => `${scope}:${id}`;
export const LIVE_EVENT = "changed";

/** What changed, by name, and whatever came with it. Nothing about it is checked but the name. */
export type LiveMessage = { kind: string } & Record<string, unknown>;

export interface LiveListener {
  onMessage: (message: LiveMessage) => void;
  /** Something may have been missed: just joined (again), or the screen is being looked at again. */
  onCatchUp: (why: "joined" | "woke") => void;
}

interface Entry {
  topic: string;
  /** Null until the sign-in token is ready, and between a refused join and the next try. */
  channel: RealtimeChannel | null;
  /** Waiting for the token. Its own object each time, so a wait that was given up on never joins. */
  waiting: object | null;
  listeners: Set<LiveListener>;
  /** Joins refused or closed by the server in a row. */
  failures: number;
  retry: ReturnType<typeof setTimeout> | null;
}

/**
 * How long to wait after the server turns a join down or closes it, which supabase-js would otherwise either
 * repeat for as long as the screen is open or never. Then not until the screen is looked at again.
 */
export const RETRY_MS = [2_000, 10_000, 30_000];
/** Away for less than this, nothing is fetched on the way back. */
export const AWAY_MS = 10_000;

const entries = new Map<string, Entry>();
let client: () => SupabaseClient = getRealtimeClient;

export function listen(topic: string, listener: LiveListener): () => void {
  let entry = entries.get(topic);
  if (!entry) {
    entry = { topic, channel: null, waiting: null, listeners: new Set(), failures: 0, retry: null };
    entries.set(topic, entry);
    if (entries.size === 1) watchForWaking();
    join(entry);
  }
  // Its own object, so a listener that is given twice is counted twice.
  const mine = { ...listener };
  entry.listeners.add(mine);
  const joined = entry;
  return () => {
    if (!joined.listeners.delete(mine) || joined.listeners.size > 0) return;
    entries.delete(topic);
    leave(joined);
    if (entries.size === 0) stopWatching();
  };
}

/**
 * The first join of a page load has to wait for the sign-in token: one that goes out before it is turned down, and
 * supabase-js only tries again seconds later (#1800). Many joins at once share one wait.
 */
let token: Promise<void> | null = null;
const tokenReady = () =>
  (token ??= client().realtime.setAuth()
    .catch((e: unknown) => console.error("[live] couldn't read the sign-in token:", e))
    .finally(() => (token = null)));

function join(entry: Entry): void {
  const wait = (entry.waiting = {});
  void tokenReady().then(() => {
    if (entry.waiting !== wait) return;
    entry.waiting = null;
    joinNow(entry);
  });
}

function joinNow(entry: Entry): void {
  const channel = client().channel(entry.topic, { config: { private: true, broadcast: { replication_ready: true } } });
  entry.channel = channel;
  // A channel that has been let go still reports; only the current one counts.
  const current = () => entry.channel === channel;
  channel
    .on("broadcast", { event: LIVE_EVENT }, ({ payload }) => {
      if (current() && typeof payload?.kind === "string") for (const l of [...entry.listeners]) l.onMessage(payload as LiveMessage);
    })
    // Joined isn't listening yet: when Realtime has to start reading the database first, what changes meanwhile is
    // never sent. It says when it has started, and that is when nothing more can be missed (#1801).
    .on("system", {}, (said: { status?: string; extension?: string }) => {
      if (current() && said.status === "ok" && said.extension === "system") catchUp(entry, "joined");
    })
    .subscribe((status, error) => {
      if (!current()) return;
      if (status === "SUBSCRIBED") {
        entry.failures = 0;
        catchUp(entry, "joined");
        return;
      }
      if (!isDeadChannel(status, false)) return;
      console.error(`[live] ${entry.topic} is not live (${status}${error ? `: ${error.message}` : ""}). Changes made elsewhere won't show until it is.`);
      // A lost connection is supabase-js's to mend, and it does. A refusal or a close is not.
      if (status === "CLOSED" || /unauthorized/i.test(error?.message ?? "")) {
        leave(entry);
        const wait = RETRY_MS[entry.failures++];
        if (wait !== undefined) entry.retry = setTimeout(() => join(entry), wait);
      }
    });
}

function leave(entry: Entry): void {
  if (entry.retry) clearTimeout(entry.retry);
  entry.retry = null;
  entry.waiting = null;
  const { channel } = entry;
  entry.channel = null;
  if (channel) void client().removeChannel(channel);
}

function catchUp(entry: Entry, why: "joined" | "woke"): void {
  for (const l of [...entry.listeners]) l.onCatchUp(why);
}

// ── Coming back ────────────────────────────────────────────────────────────
// A phone in a pocket loses its connection without being told. The connection notices and rejoins by itself, but
// that can take most of a minute, so looking at the screen again fetches at once.

let awaySince: number | null = null;
const onVisibility = () => {
  if (document.visibilityState === "hidden") awaySince ??= Date.now();
  else back();
};
const onOffline = () => {
  awaySince ??= Date.now();
};
function back(): void {
  const away = awaySince === null ? 0 : Date.now() - awaySince;
  awaySince = null;
  if (away >= AWAY_MS) wake();
}
/** Fetch what may have been missed, and try again to join what was given up on. */
export function wake(): void {
  for (const entry of entries.values()) {
    if (!entry.channel && !entry.waiting) {
      if (entry.retry) clearTimeout(entry.retry);
      entry.retry = null;
      entry.failures = 0;
      join(entry);
    }
    catchUp(entry, "woke");
  }
}
function watchForWaking(): void {
  if (typeof window === "undefined") return;
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("offline", onOffline);
  window.addEventListener("online", back);
}
function stopWatching(): void {
  if (typeof window === "undefined") return;
  document.removeEventListener("visibilitychange", onVisibility);
  window.removeEventListener("offline", onOffline);
  window.removeEventListener("online", back);
  awaySince = null;
}

/** FOR TESTS: listen with this client. */
export function __useClient(make: () => SupabaseClient): void {
  client = make;
  token = null;
}
