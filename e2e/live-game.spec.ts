import { expect, test, type Page } from "@playwright/test";
import { FINISHED_WORD, GAME_STATE_WORD, GEAR_WORD, NEWER_WORD } from "../src/lib/vocabulary";
import { call, cell, database, newGame, openLive, press, putAway, score, total, traffic, twoPhones, type TwoPhones } from "./twoPhones";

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
  await cell(bob, "Bob", 1).click();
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
  await ann.getByRole("button", { name: /^Finish game Ann wins with 7/ }).click();
  await ann.getByRole("dialog").getByRole("button", { name: "Finish game", exact: true }).click();
  await expect(bob.getByRole("heading", { name: "Ann won" })).toBeVisible();
  await expect(bob.getByLabel("Keypad")).toHaveCount(0);

  await ann.getByRole("link", { name: "Settings" }).click();
  await ann.getByRole("button", { name: /^Delete/ }).click();
  await ann.getByRole("button", { name: /^Delete/ }).last().click();
  await expect(bob.getByRole("grid", { name: "Scores" })).toHaveCount(0, { timeout: 10_000 });
});

test("Cancel while correcting puts everyone's scores back, on both phones, and a late one can't change them (P3-16)", async () => {
  const { ann, bob } = phones;
  const { gameId, seats } = await newGame(phones);
  for (const [playerId, value] of [[seats.ann, 10], [seats.bob, 20]] as const) await call(ann, "play.setScore", { gameId, playerId, label: "1", value, enteredAt: new Date().toISOString() });
  await call(ann, "play.finish", { gameId });
  await Promise.all([openLive(ann, gameId), openLive(bob, gameId)]);
  await ann.setViewportSize({ width: 390, height: 667 });
  const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
  const question = ann.getByRole("group", { name: FINISHED_WORD.undoAsk });
  const finished = async (page: Page) => {
    await expect(page.getByRole("heading", { name: "Bob won" })).toBeVisible();
    await expect(cell(page, "Ann", 1)).toHaveAccessibleName("Ann, Round 1: 10");
    await expect(cell(page, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 20");
  };

  // Nothing is different: it closes, and doesn't ask.
  await button(ann, FINISHED_WORD.correct).click();
  await expect(bob.getByText(FINISHED_WORD.open)).toBeVisible();
  await expect(button(bob, FINISHED_WORD.cancel), "Bob doesn't run it").toHaveCount(0);
  await button(ann, FINISHED_WORD.cancel).click();
  await finished(ann);
  await expect(question).toHaveCount(0);
  await finished(bob);

  // Bob's fix is the only one, and Ann is asked about it.
  await button(ann, FINISHED_WORD.correct).click();
  await expect(bob.getByText(FINISHED_WORD.open)).toBeVisible();
  await score(bob, "Bob", 1, "3");
  await expect(cell(ann, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 3");
  await cell(ann, "Ann", 1).click();
  for (const part of [button(ann, FINISHED_WORD.cancel), button(ann, FINISHED_WORD.save), ann.getByLabel("Keypad"), cell(ann, "Ann", 1)]) await expect(part).toBeInViewport({ ratio: 1 });
  await button(ann, FINISHED_WORD.cancel).click();
  await expect(question).toBeInViewport({ ratio: 1 });
  await expect(ann.getByLabel("Keypad")).toHaveCount(0);
  await question.getByRole("button", { name: FINISHED_WORD.keepCorrecting }).click();
  await expect(ann.getByLabel("Keypad")).toBeVisible();
  await expect(cell(ann, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 3");

  // Typed and not entered yet is a change too. It can't reach the server, says so, and then does.
  await press(ann, "7");
  await button(ann, FINISHED_WORD.cancel).click();
  await expect(question).toBeVisible();
  await ann.route("**/play.cancelCorrection*", (route) => route.abort());
  await question.getByRole("button", { name: FINISHED_WORD.undo }).click();
  await expect(question.getByText(FINISHED_WORD.undoFailed)).toBeVisible();
  await ann.unroute("**/play.cancelCorrection*");

  // Another of Bob's is held on its way until it's over. Neither phone may ever call Ann the winner: 7 against 3.
  let letGo!: () => void;
  const held = new Promise<void>((r) => (letGo = r));
  await bob.route("**/play.setScore*", async (route) => {
    await held;
    await route.continue();
  });
  await score(bob, "Ann", 1, "55");
  for (const page of [ann, bob]) await page.evaluate(() => new MutationObserver(() => {
    if (/Ann won/.test(document.body.innerText)) Object.assign(window, { wrong: true });
  }).observe(document.body, { childList: true, subtree: true, characterData: true }));
  await question.getByRole("button", { name: FINISHED_WORD.undo }).click();
  await finished(ann);
  await finished(bob);
  const late = bob.waitForResponse((r) => r.url().includes("play.setScore"));
  letGo();
  await late;
  await bob.waitForTimeout(1_000);
  for (const page of [ann, bob]) {
    await finished(page);
    expect(await page.evaluate(() => "wrong" in window)).toBe(false);
    await expect(page.getByText(/not saved|This game is finished/)).toHaveCount(0);
  }
  const { scores } = await call<{ scores: { unitId: string; value: number }[] }>(ann, "play.get", { gameId }, true);
  expect(new Map(scores.map((s) => [s.unitId, s.value]))).toEqual(new Map([[seats.ann, 10], [seats.bob, 20]]));

  // A finished game's name can be changed, and nothing else about it.
  await ann.getByRole("link", { name: GEAR_WORD.settings }).click();
  await ann.getByRole("button", { name: /^Game name/ }).click();
  await ann.getByRole("textbox", { name: "Game name" }).fill("Christmas");
  await ann.keyboard.press("Enter");
  await expect(ann.getByText(GEAR_WORD.players, { exact: true })).toHaveCount(0);
  await expect(bob.getByRole("heading", { name: "Christmas" })).toBeVisible();
});

/** Another spec running beside this one, on the same logins, makes Home read. CI runs one at a time. */
test("Home shows the standings of a live game as it's scored, without reading anything", async () => {
  const { ann, bob } = phones;
  const { gameId, seats } = await newGame(phones, "Home card");
  const enter = (label: string, value: number) => call(ann, "play.setScore", { gameId, playerId: seats.bob, label, value, enteredAt: new Date().toISOString() });
  await enter("1", 100);
  const card = bob.locator(`a[href="/game/${gameId}"]`);
  await bob.goto("/");
  await expect(card).toHaveText(/LiveTwo phones \d+Bob 100 · 1 more$/);
  await bob.waitForTimeout(3_500); // joined, and caught up
  const asked = traffic(bob);
  await enter("2", 12);
  await expect(card).toHaveText(/LiveTwo phones \d+Bob 112 · 1 more$/);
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
  await expect(card).toHaveText(/LiveTwo phones \d+Bob 113 · 1 more$/);
});

test("Home says a finished game is in review while it's being corrected, without reading anything (P3-16)", async () => {
  const { ann, bob } = phones;
  const { gameId, seats } = await newGame(phones, "Reviewed");
  const enter = (value: number) => call(ann, "play.setScore", { gameId, playerId: seats.bob, label: "1", value, enteredAt: new Date().toISOString() });
  await enter(20);
  await call(ann, "play.finish", { gameId });
  const row = bob.locator(`a[href="/game/${gameId}"]`);
  const badge = row.getByText(GAME_STATE_WORD.inReview, { exact: true });
  const DAY = /[A-Z][a-z]{2} \d{1,2}$/;
  await bob.goto("/");
  await expect(row).toHaveText(DAY);
  await bob.waitForTimeout(3_500); // joined, and caught up
  const asked = traffic(bob);
  const reopened = async () => {
    await call(ann, "play.reopen", { gameId });
    await expect(badge).toBeVisible();
    await expect(row).not.toHaveText(DAY);
  };
  const closed = async () => {
    await expect(row).toHaveText(DAY);
    await expect(badge).toHaveCount(0);
  };

  await reopened();
  await enter(25);
  await call(ann, "play.finish", { gameId });
  await closed();

  await reopened();
  await enter(30);
  const { correctionId } = await call<{ correctionId: string }>(ann, "play.get", { gameId }, true);
  expect(await call(ann, "play.cancelCorrection", { gameId, correctionId, sure: true })).toEqual({ closed: true });
  await closed();

  // The worker, a day after it was opened.
  await reopened();
  await database.from("games").update({ corrections_open: false }).eq("id", gameId);
  await closed();
  await bob.waitForTimeout(2_500);
  expect(asked).toEqual([]);
});

test("a game opened from Home is drawn at once, and nothing moves when its scores are in", async () => {
  const { ann, bob } = phones;
  const { gameId, seats } = await newGame(phones, "At once");
  for (const [playerId, label, value] of [[seats.bob, "1", 10], [seats.bob, "2", 20], [seats.ann, "3", 1]] as const) await call(ann, "play.setScore", { gameId, playerId, label, value, enteredAt: new Date().toISOString() });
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

test("a player who doesn't run the game scores for everyone, and asks for a finish when nobody has scored for three days", async () => {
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
  // Next goes through everyone, as it does for Ann.
  await press(bob, "7", "Next", "8", "Next");
  await expect(cell(ann, "Ann", 2)).toHaveAccessibleName("Ann, Round 2: 7");
  await expect(cell(ann, "Bob", 2)).toHaveAccessibleName("Bob, Round 2: 8");
  await score(bob, "Ann", 1, "13");
  await expect(cell(ann, "Ann", 1)).toHaveAccessibleName("Ann, Round 1: 13");
  await expect(bob.getByText(/No scores since/)).toHaveCount(0);

  const old = new Date(Date.now() - 4 * 86_400_000).toISOString();
  await expect.poll(async () => (await database.from("score_entries").update({ submitted_at: old, entered_at: old }).eq("game_id", gameId).select("id")).data?.length).toBe(4);
  await Promise.all([openLive(ann, gameId), openLive(bob, gameId)]);
  await expect(bob.getByRole("heading", { name: /^No scores since/ })).toBeVisible();
  await expect(bob.getByText("Ann is the organizer and can finish the game.")).toBeVisible();
  await expect(ann.getByText(/No scores since/), "she can finish it").toHaveCount(0);
  await bob.getByRole("button", { name: "Ask Ann to finish the game" }).click();
  const [toBob, toAnn] = [bob.getByRole("heading", { name: "You asked Ann to finish the game" }), ann.getByRole("heading", { name: "Bob wants you to finish the game" })];
  await expect(toBob).toBeVisible();
  await expect(bob.getByText(/^If nobody does, it finishes by itself on /)).toBeVisible();
  await expect(toAnn).toBeVisible();
  await expect(ann.getByText(/^If you don\u2019t, it finishes by itself on /)).toBeVisible();
  await expect(bob.getByRole("button", { name: "Finish game" })).toHaveCount(0);

  // A score calls it off on both.
  await press(bob, "1", "Next");
  for (const heading of [toAnn, toBob]) await expect(heading).toHaveCount(0);

  await database.from("score_entries").update({ submitted_at: old, entered_at: old }).eq("game_id", gameId);
  await call(bob, "play.askToFinish", { gameId });
  await expect(toAnn).toBeVisible();
  await ann.locator("section", { has: toAnn }).getByRole("button", { name: "Finish game" }).click();
  // It asks first, like the others (Zach, 29 Dec).
  await ann.getByRole("dialog").getByRole("button", { name: "Finish game" }).click();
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

test("a late score that lost to a newer one is told under the table, one at a time, and can go back", async () => {
  const { ann, bob } = phones;
  const { gameId, seats } = await newGame(phones);
  await call(ann, "play.setScore", { gameId, playerId: seats.ann, label: "1", value: 1, enteredAt: new Date().toISOString() });
  await Promise.all([openLive(ann, gameId), openLive(bob, gameId)]);
  const enter = (label: string, value: number) => call(ann, "play.setScore", { gameId, playerId: seats.bob, label, value, enteredAt: new Date().toISOString() });

  // Saved, and then changed: it only changes.
  await score(bob, "Bob", 1, "3");
  await expect(cell(ann, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 3");
  await enter("1", 4);
  await expect(cell(bob, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 4");
  await bob.waitForTimeout(1_000);
  await expect(bob.getByRole("button", { name: /^(Use|Keep) / })).toHaveCount(0);

  // Bob's scores leave his phone after Ann's newer ones for the same cells are in.
  const whileSlow = async (work: () => Promise<unknown>) => {
    let letGo!: () => void;
    const held = new Promise<void>((r) => (letGo = r));
    await bob.route(/play\.(set|clear)Score/, async (route) => {
      await held;
      await route.continue();
    });
    await work();
    letGo();
  };
  await whileSlow(async () => {
    await score(bob, "Bob", 1, "12");
    await score(bob, "Bob", 2, "8");
    await enter("1", 15);
    await enter("2", 9);
    await cell(bob, "Bob", 1).click();
  });
  await expect(cell(bob, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 15");
  // On that very cell, it waits. The other is told meanwhile.
  await expect(bob.getByText("Ann changed Bob's score to 9")).toBeVisible();
  await expect(bob.getByText("Ann changed Bob's score to 15")).toHaveCount(0);
  const keypad = await bob.getByLabel("Keypad").boundingBox();
  await cell(bob, "Bob", 3).click();
  await expect(bob.getByText("Ann changed Bob's score to 15")).toBeVisible();
  await expect(bob.getByText("Round 1. It was 12.")).toBeVisible();
  expect(await bob.getByLabel("Keypad").boundingBox(), "the keypad stays where it is").toEqual(keypad);
  await expect(bob.getByText(NEWER_WORD.place(1, 2))).toBeVisible();
  await expect(ann.getByText(/^It was|changed Bob/)).toHaveCount(0);

  await bob.getByRole("button", { name: "Use 12" }).click();
  await expect(cell(ann, "Bob", 1)).toHaveAccessibleName("Bob, Round 1: 12");
  await expect(ann.getByText(/changed Bob/), "Ann's was saved").toHaveCount(0);
  await expect(bob.getByText("Ann changed Bob's score to 9")).toBeVisible();
  await expect(bob.getByText(NEWER_WORD.place(2, 2))).toBeVisible();
  await bob.getByRole("button", { name: "Keep 9" }).click();
  await expect(bob.getByRole("button", { name: /^(Use|Keep) / })).toHaveCount(0);

  await whileSlow(async () => {
    await score(bob, "Bob", 1, "13");
    await call(ann, "play.clearScore", { gameId, playerId: seats.bob, label: "1", enteredAt: new Date().toISOString() });
  });
  await expect(bob.getByText("Bob's score was cleared")).toBeVisible();
  await expect(bob.getByRole("button", { name: "Leave empty" })).toBeVisible();
  // Left, and not asked again.
  await bob.getByRole("link", { name: "Back" }).click();
  await openLive(bob, gameId);
  await expect(bob.getByText("Bob's score was cleared")).toHaveCount(0);
});

/** Ann is Zach here, and the rest are typed in. */
async function familyGame({ ann, crewId, people }: TwoPhones, names: string[], scores: (number | null)[], title = names[0]) {
  await call(ann, "people.rename", { personId: people.ann, name: "Zach" });
  const gameId = crypto.randomUUID();
  const players = names.map((name, seat) => ({ id: crypto.randomUUID(), seat, ...(name === "Zach" ? { personId: people.ann } : { name }) }));
  await call(ann, "play.start", { gameId, crewId, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { name: title, players } });
  const enter = (who: number, value: number, round = "1") => call(ann, "play.setScore", { gameId, playerId: players[who].id, label: round, value, enteredAt: new Date().toISOString() });
  for (const [i, value] of scores.entries()) if (value !== null) await enter(i, value);
  const line = ann.locator(`a[href="/game/${gameId}"] .type-sub`).first();
  /** What it says, what it could hold, and how wide each longer line would be. */
  const shown = () => line.evaluate((el) => {
    const text = [...el.childNodes].filter((n) => !(n as HTMLElement).ariaHidden).map((n) => n.textContent).join("");
    return { text, room: el.getBoundingClientRect().width, spills: el.scrollWidth > el.clientWidth };
  });
  const wide = (text: string) => line.evaluate((el, t) => {
    const ruler = Object.assign(document.createElement("span"), { textContent: t });
    ruler.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
    el.append(ruler);
    const { width } = ruler.getBoundingClientRect();
    ruler.remove();
    return width;
  }, text);
  return { gameId, line, enter, shown, wide };
}

test("a live game on Home shows its standings: whole people, as many as fit, and how many are left", async () => {
  const { ann } = phones;
  const family = await familyGame(phones, ["Mom", "Dad", "Kate", "Lou", "Zach"], [54, 30, 25, null, null]);
  const long = await familyGame(phones, ["Christopher", "Alexander", "Benjamin", "Mary Ann", "Zach"], [1240, 1185, 1102, 1050, 1003]);
  const longest = await familyGame(phones, ["Maximiliana Montgomery-Featherstone", "Zach"], [1240, 1003], "Thursday night at the lake house, all of us");
  await ann.goto("/");
  await expect(family.line).toHaveText("Mom 54 \u00b7 Dad 30 \u00b7 Kate 25 \u00b7 2 more");
  const everyone = ["Christopher 1240", "Alexander 1185", "Benjamin 1102", "Mary Ann 1050", "Zach 1003"];
  const lineOf = (n: number) => [...everyone.slice(0, n), ...(n < 5 ? [`${5 - n} more`] : [])].join(" \u00b7 ");
  for (const width of [320, 390, 560, 1280]) {
    await ann.setViewportSize({ width, height: 844 });
    await expect(async () => {
      const { text, room, spills } = await long.shown();
      const n = everyone.findIndex((_, i) => text === lineOf(i + 1)) + 1;
      expect(n, `"${text}" at ${width}`).toBeGreaterThan(0);
      expect(spills).toBe(false);
      if (n < 5) expect(await long.wide(lineOf(n + 1)), "one more doesn't fit").toBeGreaterThan(room);
    }).toPass({ timeout: 5_000 });
  }
  expect((await long.shown()).text).toBe(lineOf(5));

  // Too long alone: the name is cut, and the score and the count are all there.
  await ann.setViewportSize({ width: 390, height: 844 });
  const [name, rest] = [longest.line.locator("span").nth(0), longest.line.locator("span").nth(1)];
  await expect(rest).toHaveText(" 1240 \u00b7 1 more");
  expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow)).toBe("ellipsis");
  expect((await longest.shown()).spills).toBe(false);

  // Live ends the name's line, a long name stops short of it, and the standings run the whole width under both.
  const card = ann.locator(`a[href="/game/${longest.gameId}"]`);
  const title = card.locator(".type-row-title");
  const [box, live, line] = await Promise.all([title.boundingBox(), card.getByText("Live", { exact: true }).boundingBox(), longest.line.boundingBox()]);
  expect(await title.evaluate((el) => el.scrollWidth > el.clientWidth), "the name is cut").toBe(true);
  expect(live!.x).toBeGreaterThanOrEqual(box!.x + box!.width);
  expect(live!.y + live!.height).toBeLessThanOrEqual(line!.y);
  expect(Math.abs(line!.x - box!.x)).toBeLessThan(1);
  expect(Math.abs(line!.x + line!.width - live!.x - live!.width)).toBeLessThan(1);

  // Someone else's score, as it comes in.
  await ann.waitForTimeout(3_500);
  const asked = traffic(ann);
  await family.enter(1, 40, "2");
  await expect(family.line).toHaveText("Dad 70 \u00b7 Mom 54 \u00b7 Kate 25 \u00b7 2 more");
  expect(asked).toEqual([]);
});
