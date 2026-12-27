import { expect, test } from "@playwright/test";
import { call, cell, newGame, openLive, press, total, traffic, twoPhones, type TwoPhones } from "./twoPhones";

/** One game on two phones (P2-10). Ann runs it; Bob plays. */
test.describe.configure({ mode: "serial" });

let phones: TwoPhones;
test.beforeEach(async ({ browser }) => {
  phones = await twoPhones(browser);
});
test.afterEach(async () => {
  await phones.ann.context().close();
  await phones.bob.context().close();
});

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
