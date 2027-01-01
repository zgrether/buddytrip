import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEST_EMAIL_KEY } from "@/__tests__/helpers/emailKey";
import type { AuthData } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import * as mailApp from "@/app/stop/mail/route";
import StopPage from "@/app/stop/page";
import { appRouter } from "../router";
import { createCallerFactory } from "../trpc";
import { addressHash, addressKeyPrint } from "./addressHash";
import { stopLinks } from "./stopLink";

// The font is fetched by the build, not by a test.
vi.mock("next/font/google", () => ({ Caveat_Brush: () => ({ className: "" }) }));

/** The stop page and a mail app's Unsubscribe button, on the local stack. What a stop does in each crew is row 160's in `CREWS_FOUNDATION.md`. */
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const users: AuthData = JSON.parse(readFileSync(resolve(__dirname, "../../../.test-auth.json"), "utf8"));
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const owner = users.owner;
const ann = createCallerFactory(appRouter)({
  supabase: createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { ...options, accessToken: async () => owner.access_token }),
  user: { id: owner.id, email: owner.email }, membershipCache: new Map(),
});

const crews: string[] = [];
beforeEach(() => vi.stubEnv("EMAIL_HASH_KEY", TEST_EMAIL_KEY));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(async () => {
  for (const id of crews) await deleteTestCrew(admin, id);
});

/** Someone who has been emailed an invite, which is what puts the hash by their address (`invite_to_send`), and the two halves of their link. */
const invited = async () => {
  const email = `mom@${randomUUID().slice(0, 8)}.stop.test`;
  const { id: crewId } = await ann.crews.create({ name: "Stop" });
  crews.push(crewId);
  const { id } = await ann.people.add({ crewId, name: "Mom", email });
  const hash = addressHash(email);
  const { error } = await admin.from("person_contacts").update({ address_hash: hash }).eq("person_id", id);
  if (error) throw new Error(error.message);
  const links = stopLinks(hash);
  const { a, s } = Object.fromEntries(new URL(links.page).searchParams) as { a: string; s: string };
  return {
    a, s, links,
    inCrew: async () => (await ann.people.list({ crewId, state: "pending" })).people.length,
    stopped: async () => {
      const { data, error } = await admin.rpc("invites_stopped", { p_address_hash: hash, p_key_print: addressKeyPrint() });
      if (error) throw new Error(error.message);
      return data as boolean;
    },
  };
};
const open = async (query: { a?: string | string[]; s?: string | string[] }) => (await StopPage({ searchParams: Promise.resolve(query) })).props;
/** The page's own two buttons. */
const press = async (link: string, method: "POST" | "DELETE") => (await mailApp[method](new NextRequest(link, { method }))).status;
/** As RFC 8058 has a mail app send it: this body, no cookies. */
const unsubscribe = (link: string) =>
  mailApp.POST(new NextRequest(link, { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } }));
const other = (hex: string) => (hex[0] === "0" ? "1" : "0") + hex.slice(1);

describe("the link", () => {
  it("holds no address, and opening it changes nothing, as a page or from a mail app's button", async () => {
    const mom = await invited();
    expect(JSON.stringify(mom.links)).not.toMatch(/mom|@|stop\.test/);
    expect(await open(mom)).toEqual({ link: { a: mom.a, s: mom.s }, stopped: false });
    const answer = mailApp.GET(new NextRequest(mom.links.oneClick));
    expect([answer.status, answer.headers.get("location")]).toEqual([307, `/stop${new URL(mom.links.page).search}`]);
    expect([await mom.stopped(), await mom.inCrew()]).toEqual([false, 1]);
  });

  it("stops and allows again, signed out, and the page says which it is", async () => {
    const mom = await invited();
    expect([await press(mom.links.oneClick, "POST"), await press(mom.links.oneClick, "POST")]).toEqual([200, 200]);
    expect([await mom.stopped(), await mom.inCrew()]).toEqual([true, 0]);
    expect(await open(mom)).toMatchObject({ stopped: true });
    expect(await press(mom.links.oneClick, "DELETE")).toBe(200);
    expect([await mom.stopped(), await mom.inCrew()], "back in no crew").toEqual([false, 0]);
    expect(await open(mom)).toMatchObject({ stopped: false });
  });

  it("without our signature is refused before the database is asked", async () => {
    const mom = await invited();
    const asked = vi.spyOn(globalThis, "fetch");
    for (const [a, s] of [[mom.a, other(mom.s)], [other(mom.a), mom.s], [mom.a, mom.a], [mom.a, ""], ["", mom.s], [mom.a.toUpperCase(), mom.s]]) {
      expect(await open({ a, s })).toEqual({ link: null });
      for (const method of ["POST", "DELETE"] as const) expect(await press(`https://app.test/stop/mail?a=${a}&s=${s}`, method), method).toBe(400);
    }
    expect(await open({ a: [mom.a, mom.a], s: mom.s })).toEqual({ link: null });
    expect(await open({})).toEqual({ link: null });
    expect(asked).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    expect(await mom.stopped()).toBe(false);
  });
});

describe("a mail app's Unsubscribe button", () => {
  it("stops at once, with no cookies, and gets a blank answer and no redirect", async () => {
    const mom = await invited();
    const answer = await unsubscribe(mom.links.oneClick);
    expect([answer.status, await answer.text(), answer.headers.get("location")]).toEqual([200, "", null]);
    expect([await mom.stopped(), await mom.inCrew()]).toEqual([true, 0]);
  });
});

describe("an outage", () => {
  it.each([["EMAIL_HASH_KEY", ""], ["EMAIL_HASH_KEY", "f".repeat(64)]])("with %s as %o nothing is said to have stopped", async (name, value) => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const mom = await invited();
    expect(await mom.stopped()).toBe(false); // the database has seen the right key by now
    // Signed with the wrong key too, so it gets as far as the database.
    vi.stubEnv(name, value);
    const link = value ? stopLinks(mom.a).oneClick : mom.links.oneClick;
    const { a, s } = Object.fromEntries(new URL(link).searchParams) as { a: string; s: string };
    expect(await open({ a, s })).toEqual({ link: null, failed: true });
    expect((await unsubscribe(link)).status).toBe(500);
    expect(await press(link, "DELETE")).toBe(500);
    expect(said.mock.calls.flat().join(" "), "with no hash in the log").not.toContain(mom.a);
    vi.stubEnv("EMAIL_HASH_KEY", TEST_EMAIL_KEY);
    expect([await mom.stopped(), await mom.inCrew()]).toEqual([false, 1]);
  });
});
