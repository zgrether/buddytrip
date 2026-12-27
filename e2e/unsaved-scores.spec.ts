import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "fs";
import { resolve } from "path";
import { call, cell, newGame, openLive, press, putAway, total, twoPhones, type TwoPhones } from "./twoPhones";

/** Scores entered on a bad connection (P1-28), in a browser: what the phone shows, keeps and sends. */
test.describe.configure({ mode: "serial" });

let phones: TwoPhones;
test.beforeEach(async ({ browser }) => {
  phones = await twoPhones(browser);
});
test.afterEach(() => putAway(phones));

const kept = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("pmdf.entries")).length);
const heldBy = async (page: Page, gameId: string) => (await call<{ scores: { label: string; value: number }[] }>(page, "play.get", { gameId }, true)).scores.map((s) => `${s.label}: ${s.value}`).sort();

test("offline, scores stay on the phone and say so, and are saved when it's back", async () => {
  const { ann, bob } = phones;
  const { gameId } = await newGame(phones);
  await openLive(bob, gameId);
  await bob.context().setOffline(true);
  await press(bob, "1", "2", "Next", "3", "0", "Next");
  await expect(total(bob, "Bob")).toHaveAccessibleName("Bob: 42");
  await expect(bob.getByText("2 scores not saved")).toBeVisible({ timeout: 15_000 });
  expect(await heldBy(ann, gameId)).toEqual([]);
  await bob.context().setOffline(false);
  await expect(bob.getByText(/not saved/)).toHaveCount(0);
  await expect.poll(() => heldBy(ann, gameId)).toEqual(["1: 12", "2: 30"]);
  expect(await kept(bob)).toBe(0);
});

test("a slow save never puts an older score back over its correction", async () => {
  const { ann, bob } = phones;
  const { gameId } = await newGame(phones);
  await openLive(bob, gameId);
  let letGo!: () => void;
  const held = new Promise<void>((r) => (letGo = r));
  let sent = 0;
  await bob.route(/play\.setScore/, async (route) => {
    if (++sent === 1) await held;
    await route.continue();
  });
  await press(bob, "1", "2", "Next");
  await expect.poll(() => sent).toBe(1);
  await cell(bob, "Bob", 1).click();
  await press(bob, "1", "5", "Next");
  await expect.poll(() => heldBy(ann, gameId)).toEqual(["1: 15"]);
  const late = bob.waitForResponse(/play\.setScore/);
  letGo();
  await late;
  await bob.waitForTimeout(1_000);
  await expect(cell(bob, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 15");
  expect(await heldBy(ann, gameId)).toEqual(["1: 15"]);
});

test("a score that wasn't saved when the app closed is there on opening it again, and loses to a newer one", async () => {
  const { ann, bob } = phones;
  const { gameId, seats } = await newGame(phones);
  await openLive(bob, gameId);
  await bob.route(/play\.setScore/, (route) => route.abort());
  await press(bob, "1", "2", "Next", "7", "Next");
  await expect.poll(() => kept(bob)).toBe(1);
  await call(ann, "play.setScore", { gameId, playerId: seats.bob, label: "2", value: 15, enteredAt: new Date().toISOString() });
  await bob.goto("about:blank");
  await bob.unroute(/play\.setScore/);
  await bob.goto(`/game/${gameId}`);
  await expect(total(bob, "Bob")).toHaveAccessibleName("Bob: 27");
  await expect(bob.getByText("Ann changed Bob's score to 15")).toBeVisible();
  await expect(bob.getByText("Round 2. It was 7.")).toBeVisible();
  expect(await heldBy(ann, gameId)).toEqual(["1: 12", "2: 15"]);
  expect(await kept(bob)).toBe(0);
});

test("on a shared phone, one person's unsaved score is never sent as the other's", async () => {
  const { ann, bob } = phones;
  const { gameId } = await newGame(phones);
  await openLive(bob, gameId);
  await bob.route(/play\.setScore/, (route) => route.abort());
  await press(bob, "1", "2", "Next");
  await expect.poll(() => kept(bob)).toBe(1);
  const login = (who: "owner" | "planner") => JSON.parse(readFileSync(resolve(__dirname, `.auth/${who}.json`), "utf8")).cookies;
  const phone = bob.context();
  const signIn = async (who: "owner" | "planner") => {
    await bob.goto("about:blank");
    await phone.clearCookies();
    await phone.addCookies(login(who));
  };

  await signIn("owner");
  await bob.unroute(/play\.setScore/);
  const sent: string[] = [];
  bob.on("request", (r) => void (r.url().includes("play.setScore") && sent.push(r.url())));
  await openLive(bob, gameId);
  await expect(bob.getByRole("link", { name: "Settings" }), "Ann is signed in").toBeVisible();
  await bob.waitForTimeout(1_000);
  await expect(total(bob, "Bob")).toHaveAccessibleName("Bob: 0");
  expect([sent, await kept(bob), await heldBy(ann, gameId)]).toEqual([[], 1, []]);

  await signIn("planner");
  await bob.goto(`/game/${gameId}`);
  await expect(total(bob, "Bob")).toHaveAccessibleName("Bob: 12");
  await expect.poll(() => heldBy(ann, gameId)).toEqual(["1: 12"]);
});
