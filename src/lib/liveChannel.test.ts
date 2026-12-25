import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __useClient, AWAY_MS, listen, RETRY_MS, wake, type LiveListener } from "./liveChannel";
import { getRealtimeClient } from "./supabase";

/** Joining, sharing, giving up and coming back, with a stand-in for the connection. The real one: live.api.test.ts. */

type Status = (status: string, error?: Error) => void;
class Channel {
  message?: (m: { payload: unknown }) => void;
  status!: Status;
  constructor(readonly topic: string, readonly options: unknown) {}
  on(_type: string, _filter: unknown, f: (m: { payload: unknown }) => void) {
    this.message = f;
    return this;
  }
  subscribe(f: Status) {
    this.status = f;
    return this;
  }
}
let made: Channel[];
let removed: Channel[];
const listener = () => ({ onMessage: vi.fn(), onCatchUp: vi.fn() }) satisfies LiveListener;
const UNAUTHORIZED = new Error('"Unauthorized: You do not have permissions to read from this Channel topic: game:1"');
const releases: (() => void)[] = [];
const on = (topic: string, l: LiveListener) => {
  const release = listen(topic, l);
  releases.push(release);
  return release;
};

const listeners = new Map<string, () => void>();
const events = {
  addEventListener: (name: string, f: () => void) => listeners.set(name, f),
  removeEventListener: (name: string) => listeners.delete(name),
};
const page = { visibilityState: "visible", ...events };
const show = (state: "visible" | "hidden") => {
  page.visibilityState = state;
  listeners.get("visibilitychange")!();
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", events);
  vi.stubGlobal("document", page);
  vi.spyOn(console, "error").mockImplementation(() => {});
  [made, removed] = [[], []];
  __useClient(() => ({
    channel: (topic: string, options: unknown) => {
      made.push(new Channel(topic, options));
      return made.at(-1);
    },
    removeChannel: (c: Channel) => {
      removed.push(c);
      c.status("CLOSED"); // as supabase-js does
    },
  }) as never);
});
afterEach(() => {
  for (const release of releases.splice(0)) release();
  __useClient(getRealtimeClient);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("one channel for each thing", () => {
  it("is shared, private, and closed by the last to leave", () => {
    const [a, b] = [listener(), listener()];
    const [leaveA, leaveB] = [on("game:1", a), on("game:1", b)];
    on("game:2", listener());
    expect(made.map((c) => c.topic)).toEqual(["game:1", "game:2"]);
    expect(made[0].options).toEqual({ config: { private: true } });
    made[0].message!({ payload: { kind: "scores" } });
    expect([a.onMessage, b.onMessage].map((f) => f.mock.calls.length)).toEqual([1, 1]);
    leaveA();
    leaveA();
    expect(removed, "b is still there").toEqual([]);
    leaveB();
    expect(removed).toEqual([made[0]]);
    expect(console.error, "closing it ourselves isn't a failure").not.toHaveBeenCalled();
  });
  it("counts the same listener twice when it is given twice", () => {
    const l = listener();
    const first = on("game:1", l);
    on("game:1", l);
    first();
    expect(removed).toEqual([]);
  });
  it("ignores a message without a name", () => {
    const l = listener();
    on("game:1", l);
    made[0].message!({ payload: null });
    made[0].message!({ payload: { cells: [] } });
    expect(l.onMessage).not.toHaveBeenCalled();
  });
});

describe("a join that doesn't hold", () => {
  it("catches up each time it is joined, and says when it is dead", () => {
    const l = listener();
    on("game:1", l);
    made[0].status("SUBSCRIBED");
    made[0].status("CHANNEL_ERROR", new Error("transport"));
    expect(console.error).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(60_000);
    expect(made, "supabase-js mends a lost connection itself").toHaveLength(1);
    made[0].status("SUBSCRIBED");
    expect(l.onCatchUp.mock.calls).toEqual([["joined"], ["joined"]]);
  });
  it("is tried again a few times when refused, and then left until the screen is looked at", () => {
    on("game:1", listener());
    for (const wait of RETRY_MS) {
      const tries = made.length;
      made.at(-1)!.status("CHANNEL_ERROR", UNAUTHORIZED);
      vi.advanceTimersByTime(wait - 1);
      expect(made).toHaveLength(tries);
      vi.advanceTimersByTime(1);
      expect(made).toHaveLength(tries + 1);
    }
    made.at(-1)!.status("CHANNEL_ERROR", UNAUTHORIZED);
    vi.advanceTimersByTime(60 * 60_000);
    expect(made).toHaveLength(1 + RETRY_MS.length);
    expect(removed, "none is left joining by itself").toHaveLength(made.length);
    wake();
    expect(made).toHaveLength(2 + RETRY_MS.length);
  });
  it("is joined again when the server closes it", () => {
    on("game:1", listener());
    made[0].status("SUBSCRIBED");
    made[0].status("CLOSED");
    vi.advanceTimersByTime(RETRY_MS[0]);
    expect(made).toHaveLength(2);
  });
  it("isn't tried again once nobody is listening", () => {
    const leave = on("game:1", listener());
    made[0].status("CHANNEL_ERROR", UNAUTHORIZED);
    leave();
    vi.advanceTimersByTime(60_000);
    expect(made).toHaveLength(1);
  });
});

describe("coming back to the screen", () => {
  it("fetches at once after a while away, and not after a glance", () => {
    const l = listener();
    on("game:1", l);
    show("hidden");
    vi.advanceTimersByTime(AWAY_MS - 1);
    show("visible");
    expect(l.onCatchUp).not.toHaveBeenCalled();
    show("hidden");
    vi.advanceTimersByTime(AWAY_MS);
    show("visible");
    expect(l.onCatchUp.mock.calls).toEqual([["woke"]]);
  });
});
