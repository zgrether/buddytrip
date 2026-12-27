import { expect, test } from "@playwright/test";
import { GEAR_WORD, NEWER_WORD } from "../src/lib/vocabulary";
import { call, cell, database, newGame, openLive, press, putAway, total, traffic, twoPhones, type TwoPhones } from "./twoPhones";

/** One game on two phones (P2-10). Ann runs it; Bob plays. */
test.describe.configure({ mode: "serial" });

let phones: TwoPhones;
test.beforeEach(async ({ browser }) => {
  phones = await twoPhones(browser);
});
test.afterEach(() => putAway(phones));

test("each sees the other's scores, and nobody reads the game again for one", async () => {
  const { ann, bob } = phones;
  const { gameId, seats } = await newGame(phones);
  // The first score also starts the game, which everyone reads again for, once.
  await call(ann, "play.setScore", { gameId, playerId: seats.ann, label: "1", value: 1, enteredAt: new Date().toISOString() });
  await Promise.all([openLive(ann, gameId), openLive(bob, gameId)]);
  const [annAsked, bobAsked] = [traffic(ann), traffic(bob)];

  await cell(ann, "Ann", 1).click();
  await press(ann, "1", "2", "Next");
  await expect(cell(bob, "Ann", 1)).toHaveAccessibleName("Ann, Round 1: 12");
  await expect(total(bob, "Ann")).toHaveAccessibleName("Ann: 12");
  await press(bob, "3", "0", "Next");
  await expect(total(ann, "Bob")).toHaveAccessibleName("Bob: 30");
  await expect(ann.locator("[data-leads=true]")).toHaveAccessibleName("Bob: 30");

  // Longer than it would wait before reading again.
  await ann.waitForTimeout(3_000);
  expect(annAsked).toEqual(["play.setScore"]);
  expect(bobAsked).toEqual(["play.setScore"]);
});

test("what someone is typing stays while the same score arrives from the other phone, and the later one wins", async () => {
  const { ann, bob } = phones;
  const { gameId } = await newGame(phones);
  await Promise.all([openLive(ann, gameId), openLive(bob, gameId)]);
  await press(bob, "1", "5");
  await cell(ann, "Bob", 1).click();
  await press(ann, "9", "Next");
  await expect(cell(ann, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 9");
  await bob.waitForTimeout(1_000);
  await expect(cell(bob, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 15");
  await press(bob, "Next");
  await expect(cell(ann, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 15");
  await expect(cell(bob, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 15");
});

test("a finish and a delete show on the other phone", async () => {
  const { ann, bob } = phones;
  const { gameId } = await newGame(phones);
  await Promise.all([openLive(ann, gameId), openLive(bob, gameId)]);
  await press(ann, "7", "Next");
  await expect(total(bob, "Ann")).toHaveAccessibleName("Ann: 7");
  await ann.getByRole("link", { name: "Settings" }).click();
  await ann.getByRole("button", { name: /^Finish Ann wins with 7/ }).click();
  await expect(bob.getByRole("heading", { name: "Ann won" })).toBeVisible();
  await expect(bob.getByLabel("Keypad")).toHaveCount(0);

  await ann.getByRole("link", { name: "Settings" }).click();
  await ann.getByRole("button", { name: /^Delete/ }).click();
  await ann.getByRole("button", { name: /^Delete/ }).last().click();
  await expect(bob.getByRole("grid", { name: "Scores" })).toHaveCount(0, { timeout: 10_000 });
});

/** Another spec running beside this one, on the same logins, makes Home read. CI runs one at a time. */
test("Home shows how I'm doing in a live game as it's scored, without reading anything", async () => {
  const { ann, bob } = phones;
  const { gameId, seats } = await newGame(phones, "Home card");
  const enter = (label: string, value: number) => call(ann, "play.setScore", { gameId, playerId: seats.bob, label, value, enteredAt: new Date().toISOString() });
  await enter("1", 100);
  const card = bob.locator(`a[href="/game/${gameId}"]`);
  await bob.goto("/");
  await expect(card).toHaveText(/Live100 pts thru 1$/);
  await bob.waitForTimeout(3_500); // joined, and caught up
  const asked = traffic(bob);
  await enter("2", 12);
  await expect(card).toHaveText(/Live112 pts thru 2$/);
  await bob.waitForTimeout(2_500);
  expect(asked).toEqual([]);

  // Into the game, which listens to the same topic Home did.
  await card.click();
  await expect(total(bob, "Bob")).toHaveAccessibleName("Bob: 112");
  await bob.waitForTimeout(3_500);
  asked.length = 0;
  await enter("3", 1);
  await expect(total(bob, "Bob")).toHaveAccessibleName("Bob: 113");
  expect(asked).toEqual([]);
  await bob.getByRole("link", { name: "Back" }).click();
  await expect(card).toHaveText(/Live113 pts thru 3$/);
});

test("a game opened from Home is drawn at once, and nothing moves when its scores are in", async () => {
  const { ann, bob } = phones;
  const { gameId, seats } = await newGame(phones, "At once");
  for (const [label, value] of [["1", 10], ["2", 20]] as const) await call(ann, "play.setScore", { gameId, playerId: seats.bob, label, value, enteredAt: new Date().toISOString() });
  await bob.goto("/");
  const card = bob.locator(`a[href="/game/${gameId}"]`);
  await expect(card).toBeVisible();

  // Nothing about the game is answered until it's let go: neither its page nor its scores.
  let letGo!: () => void;
  const held = new Promise<void>((r) => (letGo = r));
  let pressed = 0;
  await bob.route(/play\.get|\/game\/[^/]+\?_rsc/, async (route) => {
    if (route.request().url().includes("play.get")) pressed++;
    await held;
    await route.continue();
  });
  await card.hover();
  await bob.mouse.down();
  await expect.poll(() => pressed, { message: "asked for as the finger goes down" }).toBe(1);
  const at = Date.now();
  await bob.mouse.up();
  const keypad = bob.getByLabel("Keypad");
  await expect(keypad).toBeVisible();
  expect(Date.now() - at).toBeLessThan(500);
  await expect(total(bob, "Bob")).toHaveAccessibleName("Bob: 30");
  const places = () => Promise.all(["Two", "Keypad", "TOTAL", "Scores"].map(async (what) =>
    (what === "Keypad" ? keypad : what === "TOTAL" ? total(bob, "Bob") : what === "Scores" ? bob.getByRole("grid") : bob.getByRole("heading", { name: "At once" })).boundingBox()));
  const before = await places();
  await expect(bob.getByText("Loading", { exact: true })).toHaveCount(0);
  await keypad.getByRole("button", { name: "5", exact: true, includeHidden: true }).click({ force: true });
  await expect(cell(bob, "Bob", 3)).toHaveAccessibleName("Bob, Round 3: empty");
  await expect(bob.getByText("Loading", { exact: true })).toBeVisible({ timeout: 2_000 });
  letGo();
  await expect(bob.getByText("Loading", { exact: true })).toHaveCount(0);
  await press(bob, "5");
  await expect(cell(bob, "Bob", 3)).toHaveAccessibleName("Bob, Round 3: 5");
  expect(await places()).toEqual(before);
});

test("a player who doesn't run the game scores only their own, and asks for a finish when nobody has scored for three days", async () => {
  const { ann, bob } = phones;
  const { gameId, seats } = await newGame(phones);
  const enter = (playerId: string, value: number, label = "1") => call(ann, "play.setScore", { gameId, playerId, label, value, enteredAt: new Date().toISOString() });
  await enter(seats.ann, 12);
  await enter(seats.bob, 30);
  await Promise.all([openLive(ann, gameId), openLive(bob, gameId)]);
  await expect(ann.getByRole("link", { name: GEAR_WORD.settings })).toBeVisible();
  await expect(bob.getByRole("link", { name: GEAR_WORD.settings })).toHaveCount(0);
  await expect(bob.getByRole("button", { name: GEAR_WORD.rules }), "no rules are written").toHaveCount(0);
  await expect(bob.getByLabel("Keypad")).toBeVisible();
  await cell(bob, "Ann", 1).click({ force: true });
  await press(bob, "7", "Next");
  await expect(cell(bob, "Bob", 2)).toHaveAccessibleName("Bob, Round 2: 7");
  await expect(bob.getByText(/No scores since/)).toHaveCount(0);

  const old = new Date(Date.now() - 4 * 86_400_000).toISOString();
  await expect.poll(async () => (await database.from("score_entries").update({ submitted_at: old, entered_at: old }).eq("game_id", gameId).select("id")).data?.length).toBe(3);
  await Promise.all([openLive(ann, gameId), openLive(bob, gameId)]);
  await expect(bob.getByRole("heading", { name: /^No scores since/ })).toBeVisible();
  await expect(bob.getByText("Ann runs this game.")).toBeVisible();
  await expect(ann.getByText(/No scores since/), "she can finish it").toHaveCount(0);
  await bob.getByRole("button", { name: "Ask Ann to finish" }).click();
  for (const phone of [ann, bob]) {
    await expect(phone.getByRole("heading", { name: "Bob asked Ann to finish" })).toBeVisible();
    await expect(phone.getByText(/^It finishes as it stands on /)).toBeVisible();
  }
  await expect(bob.getByRole("button", { name: "Finish now" })).toHaveCount(0);

  // A score calls it off on both.
  await press(bob, "1", "Next");
  for (const phone of [ann, bob]) await expect(phone.getByRole("heading", { name: "Bob asked Ann to finish" })).toHaveCount(0);

  await database.from("score_entries").update({ submitted_at: old, entered_at: old }).eq("game_id", gameId);
  await call(bob, "play.askToFinish", { gameId });
  await ann.getByRole("button", { name: "Finish now" }).click();
  for (const phone of [ann, bob]) await expect(phone.getByRole("heading", { name: "Bob won" })).toBeVisible();
});

test("someone in the crew who isn't playing sees the scores and no keypad", async () => {
  const { ann, bob, people } = phones;
  const { gameId, seats } = await newGame(phones);
  await call(ann, "play.setScore", { gameId, playerId: seats.ann, label: "1", value: 12, enteredAt: new Date().toISOString() });
  await call(ann, "play.removePlayer", { gameId, playerId: seats.bob });
  expect(people.bob).toBeTruthy();
  await openLive(bob, gameId);
  await expect(total(bob, "Ann")).toHaveAccessibleName("Ann: 12");
  await expect(bob.getByLabel("Keypad")).toHaveCount(0);
  await expect(bob.getByRole("link", { name: GEAR_WORD.settings })).toHaveCount(0);
});

test("a score that a newer one replaced is told under the table, one at a time, and can go back", async () => {
  const { ann, bob } = phones;
  const { gameId, seats } = await newGame(phones);
  await call(ann, "play.setScore", { gameId, playerId: seats.ann, label: "1", value: 1, enteredAt: new Date().toISOString() });
  await Promise.all([openLive(ann, gameId), openLive(bob, gameId)]);
  await press(bob, "1", "2", "Next", "8", "Next");
  await expect(total(ann, "Bob")).toHaveAccessibleName("Bob: 20");
  const enter = (label: string, value: number) => call(ann, "play.setScore", { gameId, playerId: seats.bob, label, value, enteredAt: new Date().toISOString() });

  // On that very cell, it waits.
  await cell(bob, "Bob", 1).click();
  await enter("1", 15);
  await expect(cell(bob, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 15");
  await bob.waitForTimeout(1_000);
  await expect(bob.getByText("Ann changed Bob's score to 15")).toHaveCount(0);
  const keypad = await bob.getByLabel("Keypad").boundingBox();
  await cell(bob, "Bob", 3).click();
  await expect(bob.getByText("Ann changed Bob's score to 15")).toBeVisible();
  await expect(bob.getByText("Round 1. It was 12.")).toBeVisible();
  expect(await bob.getByLabel("Keypad").boundingBox(), "the keypad stays where it is").toEqual(keypad);
  await enter("2", 9);
  await expect(bob.getByText(NEWER_WORD.place(1, 2))).toBeVisible();
  await expect(ann.getByText(/^It was|changed Bob/)).toHaveCount(0);

  await bob.getByRole("button", { name: "Use 12" }).click();
  await expect(cell(ann, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 12");
  await expect(bob.getByText("Ann changed Bob's score to 9")).toBeVisible();
  await expect(bob.getByText(NEWER_WORD.place(2, 2))).toBeVisible();
  await bob.getByRole("button", { name: "Keep 9" }).click();
  await expect(bob.getByRole("button", { name: /^(Use|Keep) / })).toHaveCount(0);

  await call(ann, "play.clearScore", { gameId, playerId: seats.bob, label: "1", enteredAt: new Date().toISOString() });
  await expect(bob.getByText("Bob's score was cleared")).toBeVisible();
  await expect(bob.getByRole("button", { name: "Leave empty" })).toBeVisible();
  // Left, and not asked again.
  await bob.getByRole("link", { name: "Back" }).click();
  await openLive(bob, gameId);
  await expect(bob.getByText("Bob's score was cleared")).toHaveCount(0);
});
