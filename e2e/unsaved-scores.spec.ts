import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "fs";
import { resolve } from "path";
import { call, cell, newGame, openLive, press, putAway, score, total, twoPhones, type TwoPhones } from "./twoPhones";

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
  await score(bob, "Bob", 1, "12");
  await score(bob, "Bob", 2, "30");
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
  await score(bob, "Bob", 1, "12");
  await expect.poll(() => sent).toBe(1);
  await score(bob, "Bob", 1, "15");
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
  await score(bob, "Bob", 1, "12");
  await score(bob, "Bob", 2, "7");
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
  await score(bob, "Bob", 1, "12");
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

/** Closing a game with a score typed and not entered (P3-19). Ann runs it, and Bob won it with 20 to 10. */
test.describe("a score that's only typed when the game closes", () => {
  const save = (page: Page) => page.getByRole("button", { name: "Save scoring changes" });
  const won = (page: Page, who: string) => page.getByRole("heading", { name: `${who} won` });
  const at = (minute: number) => new Date(Date.now() - (10 - minute) * 60_000).toISOString();
  async function corrected() {
    const { ann } = phones;
    const { gameId, seats } = await newGame(phones);
    await call(ann, "play.setScore", { gameId, playerId: seats.ann, label: "1", value: 10, enteredAt: at(1) });
    await call(ann, "play.setScore", { gameId, playerId: seats.bob, label: "1", value: 20, enteredAt: at(2) });
    await call(ann, "play.finish", { gameId });
    await call(ann, "play.reopen", { gameId });
    return gameId;
  }
  /** What reaches the server, in order: a score once it's answered, a finish as it's asked for. */
  function order(page: Page) {
    const seen: string[] = [];
    page.on("response", (r) => void (r.url().includes("play.setScore") && seen.push("score saved")));
    page.on("request", (r) => void (r.url().includes("play.finish") && seen.push("finish")));
    return seen;
  }

  for (const how of ["the keypad", "a keyboard"]) {
    test(`Save enters what's typed on ${how}, and it's in the result`, async () => {
      const { ann } = phones;
      const gameId = await corrected();
      await openLive(ann, gameId);
      const seen = order(ann);
      await cell(ann, "Ann", 1).click();
      if (how === "the keypad") {
        await press(ann, "3", "0");
        await save(ann).click();
      } else {
        await ann.keyboard.type("30");
        await save(ann).focus();
        await ann.keyboard.press("Space");
      }
      await expect(won(ann, "Ann")).toBeVisible();
      await ann.waitForTimeout(1_000);
      expect(seen).toEqual(["score saved", "finish"]);
      await expect(ann.getByText(/wasn.t saved|is finished/)).toHaveCount(0);
      expect(await heldBy(ann, gameId)).toEqual(["1: 20", "1: 30"]);
    });
  }

  test("on a slow connection it waits, and takes nothing more meanwhile", async () => {
    const { ann } = phones;
    const gameId = await corrected();
    await openLive(ann, gameId);
    const seen = order(ann);
    let letGo!: () => void;
    const held = new Promise<void>((r) => (letGo = r));
    await ann.route(/play\.setScore/, async (route) => {
      await held;
      await route.continue();
    });
    await cell(ann, "Ann", 1).click();
    await press(ann, "3", "0");
    await save(ann).click();
    await expect(ann.getByRole("status").filter({ hasText: "Saving" })).toBeVisible();
    await expect(save(ann)).toBeDisabled();
    await expect(ann.getByRole("button", { name: "Cancel", exact: true })).toBeDisabled();
    await ann.keyboard.type("99");
    await expect(cell(ann, "Ann", 1)).toHaveAccessibleName("Ann, Round 1: 30");
    expect(seen).toEqual([]);
    letGo();
    await expect(won(ann, "Ann")).toBeVisible();
    expect(seen).toEqual(["score saved", "finish"]);
    expect(await heldBy(ann, gameId)).toEqual(["1: 20", "1: 30"]);
  });

  test("if it can't be saved the game stays open and says so, and Save tries again", async () => {
    const { ann } = phones;
    const gameId = await corrected();
    await openLive(ann, gameId);
    const seen = order(ann);
    await ann.route(/play\.setScore/, (route) => route.abort());
    await cell(ann, "Ann", 1).click();
    await press(ann, "3", "0");
    await save(ann).click();
    await expect(ann.getByText("1 score not saved")).toBeVisible({ timeout: 15_000 });
    await expect(save(ann)).toBeEnabled();
    await expect(cell(ann, "Ann", 1)).toHaveAccessibleName("Ann, Round 1: 30, not saved");
    expect(seen).toEqual([]);
    await ann.unroute(/play\.setScore/);
    await save(ann).click();
    await expect(won(ann, "Ann")).toBeVisible();
    expect(await heldBy(ann, gameId)).toEqual(["1: 20", "1: 30"]);
  });

  test("someone else saved first: whoever runs it is told which score, until it's opened again", async () => {
    const { ann } = phones;
    const gameId = await corrected();
    await openLive(ann, gameId);
    await cell(ann, "Ann", 1).click();
    await press(ann, "3", "0");
    await call(ann, "play.finish", { gameId });
    const told = ann.getByText("Ann's 30 wasn't saved. Tap Correct scores to change it.");
    await expect(told).toBeVisible();
    await expect(won(ann, "Bob"), "the result was made without it").toBeVisible();
    await expect(cell(ann, "Ann", 1)).toHaveAccessibleName("Ann, Round 1: 10");
    await ann.getByRole("button", { name: "Correct scores" }).click();
    await expect(save(ann)).toBeVisible();
    await expect(told).toHaveCount(0);
    await cell(ann, "Ann", 1).click();
    await press(ann, "3", "0");
    await save(ann).click();
    await expect(won(ann, "Ann")).toBeVisible();
    await expect(ann.getByText(/wasn't saved/)).toHaveCount(0);
  });

  test("someone else saved first: a player is told which score, until they leave the game", async () => {
    const { ann, bob } = phones;
    const gameId = await corrected();
    await openLive(bob, gameId);
    await cell(bob, "Bob", 1).click();
    await press(bob, "1", "4");
    await call(ann, "play.finish", { gameId });
    const told = bob.getByText("Bob's 14 wasn't saved. This game is finished.");
    await expect(told).toBeVisible();
    await expect(cell(bob, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 20");
    await bob.getByRole("link", { name: "Back" }).or(bob.getByRole("button", { name: "Back" })).first().click();
    await expect(told).toHaveCount(0);
    await bob.goto(`/game/${gameId}`);
    await expect(won(bob, "Bob")).toBeVisible();
    await expect(told).toHaveCount(0);
  });

  for (const from of ["the card between rounds", "Settings"]) {
    test(`Finish game from ${from} has what was typed just before`, async () => {
      const { ann } = phones;
      const { gameId, seats } = await newGame(phones);
      await call(ann, "play.setScore", { gameId, playerId: seats.ann, label: "1", value: 10, enteredAt: at(1) });
      await call(ann, "play.setScore", { gameId, playerId: seats.bob, label: "1", value: 20, enteredAt: at(2) });
      await openLive(ann, gameId);
      const seen = order(ann);
      await cell(ann, "Ann", 1).click();
      await press(ann, "3", "0");
      if (from === "Settings") {
        await ann.getByRole("link", { name: "Settings" }).click();
        await ann.getByRole("button", { name: /^Finish game Ann wins with 30/ }).click();
      } else {
        // Typing in the last round leaves the card up only for an earlier one, so go on to an empty round without Next.
        await cell(ann, "Ann", 2).click();
        await ann.getByRole("button", { name: "Finish game" }).click();
      }
      await ann.getByRole("dialog").getByRole("button", { name: "Finish game", exact: true }).click();
      await expect(won(ann, "Ann")).toBeVisible();
      await ann.waitForTimeout(1_000);
      expect(seen).toEqual(["score saved", "finish"]);
    });
  }

  /** Nine holes of stroke play, all in: Bob's 4s beat Ann's 5s. */
  async function golf() {
    const { ann, crewId, people } = phones;
    const [gameId, a, b] = Array.from({ length: 3 }, () => crypto.randomUUID());
    const labels = Array.from({ length: 9 }, (_, i) => String(i + 1));
    await call(ann, "play.start", {
      gameId, crewId, gameTypeId: "gtt_stroke_play",
      setup: { name: "Round", scorecardSchema: { units: { count: 9, labels } }, players: [{ id: a, personId: people.ann, seat: 0 }, { id: b, personId: people.bob, seat: 1 }] },
    });
    for (const label of labels) for (const playerId of [a, b]) await call(ann, "play.setScore", { gameId, playerId, label, value: playerId === a ? 5 : 4, enteredAt: at(1) });
    return gameId;
  }
  const box = (page: Page, who: string) => page.getByRole("button", { name: new RegExp(`^${who}, Hole 9`) });

  for (const what of ["Finish round", "Save scoring changes"]) {
    test(`golf's ${what} waits for what was just tapped, and takes nothing more meanwhile`, async () => {
      const { ann } = phones;
      const gameId = await golf();
      if (what !== "Finish round") {
        await call(ann, "play.finish", { gameId });
        await call(ann, "play.reopen", { gameId });
      }
      await ann.goto(`/game/${gameId}`);
      const seen = order(ann);
      let letGo!: () => void;
      const held = new Promise<void>((r) => (letGo = r));
      await ann.route(/play\.setScore/, async (route) => {
        await held;
        await route.continue();
      });
      await box(ann, "Bob").click();
      await press(ann, "9");
      // Finish round comes up once no box is chosen.
      if (what === "Finish round") await press(ann, "Next");
      await ann.getByRole("button", { name: what, exact: true }).click();
      const bobs = ann.locator('[aria-label^="Bob, Hole 9"]');
      await bobs.dispatchEvent("click");
      await ann.keyboard.type("1");
      await expect(bobs).toHaveAttribute("aria-label", "Bob, Hole 9: 9");
      await expect(ann.getByText("Saving", { exact: true })).toBeVisible();
      expect(seen).toEqual([]);
      letGo();
      await expect(ann.getByRole("button", { name: "Correct scores" })).toBeVisible();
      await ann.waitForTimeout(1_000);
      expect(seen).toEqual(["score saved", "finish"]);
      await expect(ann.getByText(/saved/)).toHaveCount(0);
      expect((await heldBy(ann, gameId)).filter((s) => s.startsWith("9"))).toEqual(["9: 5", "9: 9"]);
    });
  }

  test("golf someone else finished first says which score wasn't saved", async () => {
    const { ann, bob } = phones;
    const gameId = await golf();
    await bob.goto(`/game/${gameId}`);
    await box(bob, "Bob").click();
    await press(bob, "9");
    await expect(box(bob, "Bob")).toHaveAccessibleName("Bob, Hole 9: 9");
    await call(ann, "play.finish", { gameId });
    await expect(bob.getByText("Bob's 9 wasn't saved. This game is finished.")).toBeVisible();
    await expect(won(bob, "Bob")).toBeVisible();
  });

  test("the question put away while the game is finishing doesn't open the keypad again", async () => {
    const { ann } = phones;
    const { gameId, seats } = await newGame(phones);
    await call(ann, "play.setScore", { gameId, playerId: seats.ann, label: "1", value: 10, enteredAt: at(1) });
    await call(ann, "play.setScore", { gameId, playerId: seats.bob, label: "1", value: 20, enteredAt: at(2) });
    await openLive(ann, gameId);
    let letGo!: () => void;
    const held = new Promise<void>((r) => (letGo = r));
    await ann.route(/play\.finish/, async (route) => {
      await held;
      await route.continue();
    });
    await ann.getByRole("button", { name: "Finish game" }).click();
    const ask = ann.getByRole("dialog");
    await ask.getByRole("button", { name: "Finish game", exact: true }).click();
    await ask.getByRole("button", { name: "Keep playing" }).click();
    await expect(ask).toHaveCount(0);
    await ann.keyboard.type("99");
    await expect(cell(ann, "Ann", 2)).toHaveAccessibleName("Ann, Round 2: empty");
    letGo();
    await expect(won(ann, "Bob")).toBeVisible();
  });
});
