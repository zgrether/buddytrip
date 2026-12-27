import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __useClient, AWAY_MS, listen, RETRY_MS, wake, type LiveListener } from "./liveChannel";
import { getRealtimeClient } from "./supabase";

/** Joining, sharing, giving up and coming back, with a stand-in for the connection. The real one: live.api.test.ts. */

type Status = (status: string, error?: Error) => void;
class Channel {
  message?: (m: { payload: unknown }) => void;
  status!: Status;
  constructor(readonly topic: string, readonly options: unknown) {}
  system!: (said: unknown) => void;
  on(type: string, _filter: unknown, f: (m: { payload: unknown }) => void) {
    if (type === "system") this.system = f as (said: unknown) => void;
    else this.message = f;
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
/** The sign-in token, which a page load has to wait for. */
let auth: () => Promise<void>;
const settle = () => vi.advanceTimersByTimeAsync(0);
const ask = (topic: string, l: LiveListener) => {
  const release = listen(topic, l);
  releases.push(release);
  return release;
};
/** Listen, with the token there. */
const on = async (topic: string, l: LiveListener) => {
  const release = ask(topic, l);
  await settle();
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
  auth = vi.fn(async () => {});
  __useClient(() => ({
    realtime: { setAuth: () => auth() },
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
  it("is shared, private, and closed by the last to leave", async () => {
    const [a, b] = [listener(), listener()];
    const [leaveA, leaveB] = [await on("game:1", a), await on("game:1", b)];
    await on("game:2", listener());
    expect(made.map((c) => c.topic)).toEqual(["game:1", "game:2"]);
    expect(made[0].options).toEqual({ config: { private: true, broadcast: { replication_ready: true } } });
    made[0].message!({ payload: { kind: "scores" } });
    expect([a.onMessage, b.onMessage].map((f) => f.mock.calls.length)).toEqual([1, 1]);
    leaveA();
    leaveA();
    expect(removed, "b is still there").toEqual([]);
    leaveB();
    expect(removed).toEqual([made[0]]);
    expect(console.error, "closing it ourselves isn't a failure").not.toHaveBeenCalled();
  });
  it("counts the same listener twice when it is given twice", async () => {
    const l = listener();
    const first = await on("game:1", l);
    await on("game:1", l);
    first();
    expect(removed).toEqual([]);
  });
  it("ignores a message without a name", async () => {
    const l = listener();
    await on("game:1", l);
    made[0].message!({ payload: null });
    made[0].message!({ payload: { cells: [] } });
    expect(l.onMessage).not.toHaveBeenCalled();
  });
});

describe("a join that doesn't hold", () => {
  it("catches up each time it is joined, and says when it is dead", async () => {
    const l = listener();
    await on("game:1", l);
    made[0].status("SUBSCRIBED");
    made[0].status("CHANNEL_ERROR", new Error("transport"));
    expect(console.error).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(made, "supabase-js mends a lost connection itself").toHaveLength(1);
    made[0].status("SUBSCRIBED");
    expect(l.onCatchUp.mock.calls).toEqual([["joined"], ["joined"]]);
  });
  it("is tried again a few times when refused, and then left until the screen is looked at", async () => {
    await on("game:1", listener());
    for (const wait of RETRY_MS) {
      const tries = made.length;
      made.at(-1)!.status("CHANNEL_ERROR", UNAUTHORIZED);
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(made).toHaveLength(tries);
      await vi.advanceTimersByTimeAsync(1);
      expect(made).toHaveLength(tries + 1);
    }
    made.at(-1)!.status("CHANNEL_ERROR", UNAUTHORIZED);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(made).toHaveLength(1 + RETRY_MS.length);
    expect(removed, "none is left joining by itself").toHaveLength(made.length);
    wake();
    await settle();
    expect(made).toHaveLength(2 + RETRY_MS.length);
  });
  it("is joined again when the server closes it", async () => {
    await on("game:1", listener());
    made[0].status("SUBSCRIBED");
    made[0].status("CLOSED");
    await vi.advanceTimersByTimeAsync(RETRY_MS[0]);
    expect(made).toHaveLength(2);
  });
  it("isn't tried again once nobody is listening", async () => {
    const leave = await on("game:1", listener());
    made[0].status("CHANNEL_ERROR", UNAUTHORIZED);
    leave();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(made).toHaveLength(1);
  });
});

describe("coming back to the screen", () => {
  it("fetches at once after a while away, and not after a glance", async () => {
    const l = listener();
    await on("game:1", l);
    show("hidden");
    await vi.advanceTimersByTimeAsync(AWAY_MS - 1);
    show("visible");
    expect(l.onCatchUp).not.toHaveBeenCalled();
    show("hidden");
    await vi.advanceTimersByTimeAsync(AWAY_MS);
    show("visible");
    expect(l.onCatchUp.mock.calls).toEqual([["woke"]]);
  });
});

describe("the start of a page", () => {
  it("joins only once the sign-in token is there, and reads it once for everything on the page", async () => {
    let ready!: () => void;
    auth = vi.fn(() => new Promise<void>((r) => (ready = r)));
    ask("game:1", listener());
    ask("account:1", listener());
    wake();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(made).toEqual([]);
    ready();
    await settle();
    expect(made.map((c) => c.topic)).toEqual(["game:1", "account:1"]);
    expect(auth).toHaveBeenCalledOnce();
  });
  it("never joins what was left while it waited", async () => {
    ask("game:1", listener())();
    await settle();
    expect(made).toEqual([]);
    ask("game:1", listener())();
    ask("game:1", listener());
    await settle();
    expect(made, "left and asked for again is one join").toHaveLength(1);
  });
  it("still tries when the token can't be read", async () => {
    auth = () => Promise.reject(new Error("storage"));
    await on("game:1", listener());
    expect(made).toHaveLength(1);
  });
  it("catches up again when Realtime says it has started reading the database", async () => {
    const l = listener();
    await on("game:1", l);
    made[0].status("SUBSCRIBED");
    made[0].system({ status: "error", extension: "system" });
    expect(l.onCatchUp).toHaveBeenCalledTimes(1);
    made[0].system({ status: "ok", extension: "system", message: "Replication connection established" });
    expect(l.onCatchUp.mock.calls).toEqual([["joined"], ["joined"]]);
  });
});
