import { expect, test, type Page } from "@playwright/test";
import { call } from "./twoPhones";

/** The loop (GAME_LOOP.md section 10): start, score, finish, open later, correct, play again, on a phone. */
test.use({ viewport: { width: 390, height: 844 } });

const cell = (page: Page, name: string, round: number) => page.getByRole("gridcell", { name: new RegExp(`^${name}, Round ${round}:`) });
const total = (page: Page, name: string) => page.getByRole("gridcell", { name: new RegExp(`^${name}: `) });
async function enter(page: Page, digits: string) {
  for (const key of [...digits, "Next"]) await page.getByLabel("Keypad").getByRole("button", { name: key, exact: true }).click();
}
/** Another test may have this login in a crew just now, and then Start asks which crew first (P2-21; game-crew.spec.ts). */
async function start(page: Page) {
  await page.getByRole("dialog", { name: "Who\u2019s playing" }).getByRole("button", { name: /^Start/ }).click();
  const which = page.getByRole("dialog", { name: "Which crew?" });
  await expect(which.or(page.getByLabel("Keypad"))).toBeVisible();
  if (await which.isVisible()) await which.getByRole("button", { name: /^Start/ }).click();
}

test("one game, from the + to playing it again", async ({ page }) => {
  const game = `Loop ${Date.now()}`;
  await page.goto("/");
  await page.getByRole("button", { name: "Keep score", exact: true }).click();
  await page.getByRole("button", { name: /^Score sheet/ }).click();
  await page.getByRole("button", { name: /^Game name/ }).click();
  await page.getByRole("textbox", { name: "Game name" }).fill(game);
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("dialog", { name: "Add a name" }).getByRole("textbox").fill("Lou");
  await page.getByRole("dialog", { name: "Add a name" }).getByRole("button", { name: "Add", exact: true }).click();
  await start(page);

  await expect(page.getByLabel("Keypad")).toBeVisible();
  const url = page.url();
  const me = await page.getByRole("columnheader").nth(1).innerText();
  for (const score of ["12", "30", "25", "9"]) await enter(page, score);
  await expect(total(page, "Lou")).toHaveAccessibleName("Lou: 39");

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Finish game Lou wins with 39/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Finish game", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Lou won" })).toBeVisible();

  // Later: it's under Recent, and opens on the same screen.
  await page.goto("/");
  await page.getByRole("link", { name: new RegExp(game) }).click();
  await expect(page).toHaveURL(url);
  await page.getByRole("button", { name: "Correct scores" }).click();
  await expect(page.getByText("Scoring changes permitted")).toBeVisible();
  await cell(page, "Lou", 2).click();
  await enter(page, "1");
  await expect(cell(page, "Lou", 2)).toHaveAccessibleName("Lou, Round 2: 1");
  await page.getByRole("button", { name: "Save scoring changes" }).click();
  await expect(page.getByRole("heading", { name: `${me} won` })).toBeVisible();
  await page.reload();
  await expect(total(page, me)).toHaveAccessibleName(`${me}: 37`);

  await page.getByRole("button", { name: "Play again" }).click();
  await expect(page).not.toHaveURL(url);
  await expect(total(page, "Lou")).toHaveAccessibleName("Lou: 0");
  await page.goto("/");
  await expect(page.getByRole("link", { name: new RegExp(`${game}.*${me}, Lou`, "s") })).toBeVisible();
});

test("Finish game on the sheet between rounds asks first, and Low wins is said when it's on (P2-21)", async ({ page }) => {
  await page.goto("/");
  const gameId = crypto.randomUUID();
  const setup = { name: "Hearts", players: ["Mom", "Dad"].map((name, seat) => ({ id: crypto.randomUUID(), name, seat })) };
  await call(page, "play.start", { gameId, crewId: null, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup });
  await page.goto(`/game/${gameId}`);
  const finish = page.getByRole("button", { name: "Finish game", exact: true });
  await enter(page, "12");
  await expect(finish, "Dad is still to go").toHaveCount(0);
  await enter(page, "31");
  await expect(finish).toBeVisible();
  await expect(page.getByText("Dad leads with 31")).toBeVisible();
  await expect(page.getByText("After 1 round")).toBeVisible();
  await expect(page.getByText("Low wins")).toHaveCount(0);

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("radio", { name: "Lowest total" }).click();
  await expect(page.getByRole("button", { name: /^Finish game Mom wins with 12/ })).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByText("Low wins")).toBeVisible();

  await finish.click();
  const ask = page.getByRole("dialog", { name: "Finish Hearts?" });
  await expect(ask.getByText("Mom wins with 12.")).toBeVisible();
  await ask.getByRole("button", { name: "Keep playing" }).click();
  await expect(ask).toHaveCount(0);
  await page.getByLabel("Keypad").getByRole("button", { name: "4", exact: true }).click();
  await expect(finish, "the round has begun").toHaveCount(0);
  await page.getByLabel("Keypad").getByRole("button", { name: "Delete", exact: true }).click();
  await finish.click();
  await ask.getByRole("button", { name: "Finish game", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Mom won" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(`/game/${gameId}`);
});

test("someone who starts at 75 and plays no round leads, and wins (#1822)", async ({ page }) => {
  await page.goto("/");
  const gameId = crypto.randomUUID();
  const name = `Start ${Date.now()}`;
  const [riggins, julie] = [crypto.randomUUID(), crypto.randomUUID()];
  await call(page, "play.start", { gameId, crewId: null, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { name, players: [{ id: riggins, name: "Riggins", seat: 0 }, { id: julie, name: "Julie", seat: 1 }] } });
  for (const [playerId, label, value] of [[riggins, "1", 5], [riggins, "2", 49], [julie, "start", 75]]) await call(page, "play.setScore", { gameId, playerId, label, value, enteredAt: new Date().toISOString() });
  await page.goto("/");
  await expect(page.getByRole("link", { name: new RegExp(name) })).toContainText(/Julie 75.*Riggins 54/);
  await page.goto(`/game/${gameId}`);
  await expect(total(page, "Julie")).toHaveAttribute("data-leads", "true");
  await expect(total(page, "Riggins")).not.toHaveAttribute("data-leads", "true");
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Finish game Julie wins with 75/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Finish game", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Julie won" })).toBeVisible();
  await expect(page.getByText(/^2 rounds/)).toBeVisible();

  // Saved again with nothing changed, which is how one finished before the fix is put right.
  await page.getByRole("button", { name: "Correct scores" }).click();
  await page.getByRole("button", { name: "Save scoring changes" }).click();
  await expect(page.getByRole("button", { name: "Play again" })).toBeVisible();
  const { results } = await call<{ results: { player_id: string; position: number }[] }>(page, "play.get", { gameId }, true);
  expect(results.sort((a, b) => a.position - b.position).map((r) => r.player_id)).toEqual([julie, riggins]);
  await page.getByRole("button", { name: "Play again" }).click();
  await expect(total(page, "Julie"), "nobody brings their number along").toHaveAccessibleName("Julie: 0");
});

/** A score sheet with these players, each with a score in every round but the one being asked for. */
async function sheetWith(page: Page, names: string[], rounds: number, title: string) {
  await page.goto("/");
  const gameId = crypto.randomUUID();
  const players = names.map((name, seat) => ({ id: crypto.randomUUID(), name, seat }));
  await call(page, "play.start", { gameId, crewId: null, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { name: title, players } });
  for (let round = 1; round <= rounds; round++) await Promise.all(players.map((p, i) => call(page, "play.setScore", { gameId, playerId: p.id, label: String(round), value: i + round, enteredAt: new Date().toISOString() })));
  return gameId;
}
const TEN = ["Mom", "Dad", "Kate", "Steve", "Lou", "Ann", "Bob", "Cat", "Sam", "Riggins"];

test("the Finish card leaves the chosen cell in view, and TOTAL where it was on a short sheet (P2-23)", async ({ page }) => {
  const at = () => page.evaluate(() => {
    const box = (el: Element) => el.getBoundingClientRect();
    const [cell, grid] = [box(document.querySelector("[role=gridcell][aria-selected=true]")!), document.querySelector("[role=grid]")!];
    const [names, total] = [box(grid.firstElementChild!), box(grid.lastElementChild!)];
    return { clear: cell.top >= names.bottom - 1 && cell.bottom <= total.top + 1, total: Math.round(total.top) };
  });
  const card = page.getByRole("button", { name: "Finish game" });
  const digit = page.getByLabel("Keypad").getByRole("button", { name: "4", exact: true });
  await page.goto(`/game/${await sheetWith(page, ["Mom", "Dad"], 3, "Short")}`);
  await expect(card).toBeVisible();
  const { total: before } = await at();
  await digit.click();
  await expect(card).toHaveCount(0);
  expect((await at()).total).toBe(before);

  await page.goto(`/game/${await sheetWith(page, ["Mom", "Dad"], 20, "Long")}`);
  await expect(card).toBeVisible();
  await expect.poll(async () => (await at()).clear).toBe(true);
  await digit.click();
  await expect(card).toHaveCount(0);
  await expect.poll(async () => (await at()).clear).toBe(true);
  await page.getByLabel("Keypad").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(card).toBeVisible();
  await expect.poll(async () => (await at()).clear).toBe(true);
});

test.describe("ten players on a phone (P2-22)", () => {
  test.use({ hasTouch: true });
  test("the chosen cell is always in view, and a swipe on the rounds goes sideways", async ({ page }) => {
    await page.goto(`/game/${await sheetWith(page, TEN, 12, "Ten")}`);
    await expect(cell(page, "Mom", 13)).toHaveAttribute("aria-selected", "true");
    /** Wholly in view, and clear of the round numbers, the names and TOTAL. */
    const inView = (name: string, round: number) => expect.poll(() => page.evaluate(() => {
      const box = (el: Element) => el.getBoundingClientRect();
      const chosen = document.querySelector("[role=gridcell][aria-selected=true]")!;
      const [cell, grid] = [box(chosen), document.querySelector("[role=grid]")!];
      const [table, corner, total] = [box(grid.parentElement!), box(grid.querySelector("[role=columnheader]")!), box(grid.lastElementChild!)];
      const clear = cell.left >= corner.right - 1 && cell.right <= table.right + 1 && cell.top >= corner.bottom - 1 && cell.bottom <= total.top + 1;
      return `${chosen.getAttribute("aria-label")!.split(":")[0]} ${clear ? "in view" : "hidden"}, corner ${Math.round(corner.left - table.left) <= 2 ? "pinned" : "gone"}`;
    })).toBe(`${name}, Round ${round} in view, corner pinned`);
    for (const name of TEN) {
      await inView(name, 13);
      await enter(page, "5");
    }
    await inView("Mom", 14);
    for (const name of TEN.slice(1)) {
      await page.keyboard.press("ArrowRight");
      await inView(name, 14);
    }
    // Turned sideways and back. No phone turns faster than it can draw, so it is drawn sideways first (#1850).
    await page.setViewportSize({ width: 844, height: 390 });
    await inView("Riggins", 14);
    await page.setViewportSize({ width: 390, height: 844 });
    await inView("Riggins", 14);
    for (let round = 13; round > 0; round--) await page.keyboard.press("ArrowUp");
    await inView("Riggins", 1);
    for (const name of TEN.slice(0, -1).reverse()) {
      await page.keyboard.press("ArrowLeft");
      await inView(name, 1);
    }

    const cdp = await page.context().newCDPSession(page);
    const swipe = async (dx: number, dy: number) => {
      const [x, y] = [250, 300];
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: { x: number; y: number }[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
      await touch("touchStart", [{ x, y }]);
      for (let i = 1; i <= 12; i++) await touch("touchMove", [{ x: x + (dx * i) / 12, y: y + (dy * i) / 12 }]);
      await touch("touchEnd", []);
    };
    const at = () => page.evaluate(() => {
      const table = document.querySelector("[role=grid]")!.parentElement!;
      return { across: table.scrollLeft, page: document.querySelector("main")!.scrollTop + window.scrollY };
    });
    expect(await at()).toEqual({ across: 0, page: 0 });
    await swipe(0, 150);
    expect(await at()).toEqual({ across: 0, page: 0 });
    await swipe(-150, 0);
    await expect.poll(async () => (await at()).across).toBeGreaterThan(80);
    expect((await at()).page).toBe(0);
  });
});

test("a finished game's correction can add the round it missed (P2-22)", async ({ page }) => {
  const gameId = await sheetWith(page, ["Mom", "Dad"], 1, "Too early");
  await call(page, "play.finish", { gameId });
  await page.goto(`/game/${gameId}`);
  await expect(page.getByRole("heading", { name: "Dad won" })).toBeVisible();
  await expect(cell(page, "Mom", 2)).toHaveCount(0);
  await page.getByRole("button", { name: "Correct scores" }).click();
  await expect(page.getByRole("button", { name: "Save scoring changes" })).toBeVisible();
  // Past the last score there is, Next goes into the empty round, and no further (P2-24).
  await cell(page, "Dad", 1).click();
  await enter(page, "2");
  await expect(cell(page, "Mom", 2)).toHaveAttribute("aria-selected", "true");
  const next = page.getByLabel("Keypad").getByRole("button", { name: "Next", exact: true });
  for (let i = 0; i < 3; i++) await next.click();
  await expect(cell(page, "Dad", 2)).toHaveAttribute("aria-selected", "true");
  await cell(page, "Mom", 2).click();
  await enter(page, "9");
  await enter(page, "4");
  await expect(cell(page, "Mom", 3)).toHaveAccessibleName("Mom, Round 3: empty");
  await page.getByRole("button", { name: "Save scoring changes" }).click();
  await expect(page.getByRole("heading", { name: "Mom won" })).toBeVisible();
  await expect(page.getByText(/^2 rounds/)).toBeVisible();
  await expect(cell(page, "Mom", 3)).toHaveCount(0);
});

test("Enter presses the button it's on, and after a tap on a box or a key it still means Next (#1860)", async ({ page }) => {
  const gameId = await sheetWith(page, ["Mom", "Dad"], 1, "Enter");
  await call(page, "play.finish", { gameId });
  await page.goto(`/game/${gameId}`);
  await page.getByRole("button", { name: "Correct scores" }).click();
  await expect(page.getByRole("button", { name: "Save scoring changes" })).toBeVisible();
  await cell(page, "Mom", 1).click();
  await page.keyboard.press("Enter");
  await expect(cell(page, "Dad", 1), "after a box").toHaveAttribute("aria-selected", "true");
  await cell(page, "Mom", 1).click();
  await page.getByLabel("Keypad").getByRole("button", { name: "9", exact: true }).click();
  await page.keyboard.press("Enter");
  await expect(cell(page, "Mom", 1), "after a key").toHaveAccessibleName("Mom, Round 1: 9");
  await expect(cell(page, "Dad", 1)).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Save scoring changes" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Mom won" })).toBeVisible();
});

test("the address changes while the page being left is on the screen, from Home and from Start (P2-22)", async ({ page }) => {
  const title = `Swipe ${Date.now()}`;
  await sheetWith(page, ["Mom", "Dad"], 1, title);
  await page.addInitScript(() => {
    const push = history.pushState.bind(history);
    history.pushState = (state, unused, url) => {
      if (String(url).includes("/game/")) Object.assign(window, { left: `${document.querySelector("[role=dialog]") ? "a dialog over " : ""}${document.querySelector("[role=grid]") ? "a game" : "Home"}` });
      push(state, unused, url);
    };
  });
  const left = () => page.evaluate(() => (window as unknown as { left: string }).left);
  await page.goto("/");
  await page.getByRole("link", { name: new RegExp(title) }).click();
  await expect(page.getByLabel("Keypad")).toBeVisible();
  expect(await left()).toBe("Home");
  // Back before the game's own page may be there, and after it is.
  await page.goBack();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  await expect(page.getByLabel("Keypad")).toHaveCount(0);
  await page.getByRole("link", { name: new RegExp(title) }).click();
  await expect(cell(page, "Mom", 2)).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  await page.goForward();
  await expect(cell(page, "Mom", 1)).toHaveAccessibleName("Mom, Round 1: 1");

  await page.goto("/");
  await page.getByRole("button", { name: "Keep score", exact: true }).click();
  await what(page).getByRole("button", { name: /^Score sheet/ }).click();
  await start(page);
  await expect(page.getByLabel("Keypad")).toBeVisible();
  expect(await left()).toBe("Home");
  await enter(page, "7");
  await expect(page.getByRole("gridcell", { name: /, Round 1: 7$/ })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("several people join at once, each at a number of their own, and Special rules shows once there are some (P2-22)", async ({ page }) => {
  await page.goto(`/game/${await sheetWith(page, ["Mom", "Dad"], 1, "Joining")}`);
  await expect(page.getByLabel("Keypad")).toBeVisible();
  const rules = page.getByRole("button", { name: "Special rules" });
  await expect(rules).toHaveCount(0);
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "+ Add a player" }).click();
  const sheet = page.getByRole("dialog", { name: "Add a player" });
  const addName = async (name: string) => {
    await sheet.getByRole("button", { name: "Add", exact: true }).first().click();
    await page.getByRole("dialog", { name: "Add a name" }).getByRole("textbox").fill(name);
    await page.keyboard.press("Enter");
  };
  await addName("Kate");
  await expect(sheet.getByRole("button", { name: "Add Kate" })).toBeVisible();
  await addName("Steve");
  await addName("Lou");
  await expect(sheet.getByRole("textbox", { name: "Kate, Starts at" })).toHaveValue("0");
  await sheet.getByRole("textbox", { name: "Steve, Starts at" }).fill("20");
  await sheet.getByRole("textbox", { name: "Lou, Starts at" }).fill("-5");
  await sheet.getByRole("button", { name: "Add 3 players" }).click();
  await expect(sheet).toHaveCount(0);
  await page.getByRole("button", { name: /^Special rules/ }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("No phones");
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(rules).toBeVisible();
  for (const [name, number] of [["Kate", 0], ["Steve", 20], ["Lou", -5]]) await expect(total(page, String(name))).toHaveAccessibleName(`${name}: ${number}`);
});

test("one back from the sheet is Home, whichever way Settings was left (P2-22)", async ({ page }) => {
  const title = `Back ${Date.now()}`;
  await sheetWith(page, ["Mom", "Dad"], 2, title);
  await page.goto("/");
  const onHome = page.getByRole("link", { name: new RegExp(title) });
  const row = (name: RegExp) => page.getByRole("button", { name });
  const settings = async () => {
    await onHome.click();
    await page.getByRole("link", { name: "Settings" }).click();
    // Not its address, which changes a moment before the screen does: until then the arrow is the sheet's own, to Home (#1872).
    await expect(row(/^Delete game/)).toBeVisible();
  };
  const oneBackIsHome = async () => {
    await expect(page).toHaveURL(/\/game\/[^/]+$/);
    await page.goBack();
    await expect(page).toHaveURL("/");
    await expect(onHome).toBeVisible();
  };

  await settings();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(cell(page, "Mom", 3)).toHaveAttribute("aria-selected", "true");
  await oneBackIsHome();

  await settings();
  await row(/^Finish game/).click();
  await page.getByRole("dialog").getByRole("button", { name: "Finish game", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dad won" })).toBeVisible();
  await oneBackIsHome();

  await settings();
  await row(/^Correct scores/).click();
  await expect(page.getByText("Scoring changes permitted")).toBeVisible();
  await oneBackIsHome();

  await settings();
  await row(/^Reset/).click();
  await row(/^Reset/).last().click();
  await expect(cell(page, "Mom", 1)).toHaveAccessibleName("Mom, Round 1: empty");
  await expect(cell(page, "Mom", 1)).toHaveAttribute("aria-selected", "true");
  await oneBackIsHome();

  // ‹ goes back to the Home that was there, so one more back is what was before it.
  await page.goto("/you");
  await page.goto("/");
  await onHome.click();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL("/");
  await page.goBack();
  await expect(page).toHaveURL("/you");
});

for (const how of ["the arrow", "the phone's back", "the arrow, after a refresh"]) {
  test(`Settings tapped before the game's page is in, and back with ${how}, is the game and not Home (#1872)`, async ({ page }) => {
    const title = `Early ${Date.now()}`;
    await sheetWith(page, ["Mom", "Dad"], 2, title);
    await page.goto("/");
    // The game's own page is never in time. Settings is.
    let held = 0;
    await page.route(/\/game\/[^/]+\?.*_rsc/, async (route) => {
      held++;
      await new Promise((r) => setTimeout(r, 1_500));
      await route.continue().catch(() => {});
    });
    const onHome = page.getByRole("link", { name: new RegExp(title) });
    await onHome.click();
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByRole("button", { name: /^Delete game/ })).toBeVisible();
    expect(held, "the page was still on its way").toBeGreaterThan(0);
    if (how.endsWith("refresh")) await page.reload();
    if (how.startsWith("the arrow")) await page.getByRole("link", { name: "Back" }).click();
    else await page.goBack();
    await expect(cell(page, "Mom", 3)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: "Current" })).toBeHidden();
    await expect(page).toHaveURL(/\/game\/[^/]+$/);
    // The page itself, where a score is taken.
    await enter(page, "9");
    await expect(cell(page, "Mom", 3)).toHaveAccessibleName("Mom, Round 3: 9");
    await page.goBack();
    await expect(page).toHaveURL("/");
    await expect(onHome).toBeVisible();
  });
}

test("the arrow goes to the game while Settings is still loading (#1872)", async ({ page }) => {
  const gameId = await sheetWith(page, ["Mom", "Dad"], 1, "Loading");
  await page.goto("/");
  await page.goto(`/game/${gameId}`);
  let letGo!: () => void;
  const loaded = new Promise<void>((r) => (letGo = r));
  await page.route(/play\.get/, async (route) => {
    await loaded;
    await route.continue().catch(() => {});
  });
  await page.goto(`/game/${gameId}/settings`);
  await expect(page.getByRole("button", { name: /^Delete game/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Back" })).toHaveAttribute("href", `/game/${gameId}`);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(`/game/${gameId}`);
  letGo();
  await expect(cell(page, "Mom", 2)).toHaveAttribute("aria-selected", "true");
});

const HOW = ["Home", "Your games", "Start", "Start on You", "a refresh of Settings", "its own address"] as const;
for (const how of HOW) {
  test(`a deleted game is out of reach of back and forward, opened from ${how} (P2-22)`, async ({ page }) => {
    const title = `Gone ${Date.now()}`;
    const made = how.startsWith("Start") ? null : await sheetWith(page, ["Mom", "Dad"], 1, title);
    if (how === "Your games") await call(page, "play.finish", { gameId: made });
    const listed = page.getByRole("link", { name: new RegExp(title) });
    if (how === "its own address") await page.goto(`/game/${made}`);
    else {
      await page.goto(how === "Your games" || how === "Start on You" ? "/you" : "/");
      if (how === "Your games") await page.getByRole("button", { name: /^Your games/ }).click();
      if (made) await listed.click();
      else {
        await page.getByRole("button", { name: "Keep score", exact: true }).click();
        await what(page).getByRole("button", { name: /^Score sheet/ }).click();
        await start(page);
      }
    }
    await expect(page).toHaveURL(/\/game\/[^/]+$/);
    const gameId = page.url().split("/").at(-1)!;
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/settings$/);
    if (how === "a refresh of Settings") await page.reload();
    // Settings itself, and no longer the sheet it was opened from.
    await expect(page.getByRole("button", { name: /^Delete/ })).toBeVisible();
    await expect(page.locator("[role=grid]")).toHaveCount(0);
    /** Every address and every sheet from here on. */
    await page.evaluate(() => {
      const seen: string[] = [];
      Object.assign(window, { seen });
      const look = () => {
        const now = `${location.pathname}${document.querySelector("[role=grid]") ? " with a sheet" : ""}`;
        if (seen.at(-1) !== now) seen.push(now);
        requestAnimationFrame(look);
      };
      look();
    });
    await page.getByRole("button", { name: /^Delete/ }).click();
    await page.getByRole("button", { name: /^Delete/ }).last().click();
    const list = how === "Your games" ? "/you/games" : "/";
    await expect(page).toHaveURL(list);
    await expect(listed).toHaveCount(0);

    // As far as the browser goes, both ways. A page from before the last load would lose what was seen, and the list of entries below has those too.
    const step = (by: number) => page.evaluate(async (by) => {
      const nav = (window as unknown as { navigation: { currentEntry: { index: number }; entries: () => { sameDocument: boolean }[] } }).navigation;
      if (!nav.entries()[nav.currentEntry.index + by]?.sameDocument) return false;
      history.go(by);
      await new Promise((r) => setTimeout(r, 400));
      return true;
    }, by);
    for (const by of [-1, 1, -1]) for (let i = 0; i < 12 && (await step(by)); i++);
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
    expect(seen.filter((s) => s.includes("with a sheet"))).toEqual([]);
    // Opened by its own address, it has to go through that once on the way out.
    expect(seen.slice(1).filter((s) => s.includes(gameId))).toEqual(how === "its own address" ? [`/game/${gameId}`] : []);
    expect(await page.evaluate(() => (window as unknown as { navigation: { entries: () => { url: string }[] } }).navigation.entries().map((e) => e.url))).not.toContainEqual(expect.stringContaining(gameId));

    // By its address, it says so.
    await page.goto(`/game/${gameId}`);
    await expect(page.getByText("This game isn't here, or you can't see it.")).toBeVisible();
  });
}

const what = (page: Page) => page.getByRole("dialog", { name: "What are you playing?" });
const who = (page: Page) => page.getByRole("dialog", { name: "Who\u2019s playing" });

test("+ Start on a phone: back goes a step at a time, a refresh keeps it, and Start leaves nothing to go back to", async ({ page }) => {
  await page.goto("/you");
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL("/");
  await page.getByRole("button", { name: "Keep score", exact: true }).click();
  await expect(what(page)).toHaveCSS("width", "390px");
  await expect(what(page)).toHaveCSS("height", "844px");
  await what(page).getByRole("button", { name: /^Score sheet/ }).click();
  await page.reload();
  await expect(who(page).getByRole("button", { name: "Cancel" })).toBeVisible();
  await page.goBack();
  await expect(what(page)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL("/");

  await page.getByRole("button", { name: "Keep score", exact: true }).click();
  await what(page).getByRole("button", { name: /^Score sheet/ }).click();
  await who(page).getByRole("button", { name: /^Start/ }).click();
  await expect(page.getByLabel("Keypad")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1440, height: 820 } });
  test("+ New opens over a live game and leaves it as it was", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "+ New" }).click();
    await what(page).getByRole("button", { name: /^Score sheet/ }).click();
    await who(page).getByRole("button", { name: /^Start/ }).click();
    await expect(page.getByLabel("Keypad")).toBeVisible();
    await expect(page.locator("[role=gridcell][aria-selected=true]")).toBeVisible();
    const url = page.url();
    const me = await page.getByRole("columnheader").nth(1).innerText();
    await page.evaluate(() => Object.assign(window, { stillHere: true }));
    const loads: string[] = [];
    page.on("request", (r) => r.url().includes("play.get") && loads.push(r.url()));

    // Typed, with no Next: it's saved as the layer opens.
    const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.ok());
    await page.keyboard.type("47");
    await page.getByRole("button", { name: "+ New" }).click();
    await saved;
    await expect(what(page)).toHaveCSS("width", "480px");
    await what(page).getByRole("button", { name: /^Score sheet/ }).click();
    await who(page).getByRole("button", { name: "Back" }).click();
    await what(page).getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(url);
    await expect(cell(page, me, 1)).toHaveAccessibleName(`${me}, Round 1: 47`);

    // The other ways out, from either step. A second Escape doesn't leave the game.
    await page.getByRole("button", { name: "+ New" }).click();
    await what(page).getByRole("button", { name: /^Score sheet/ }).click();
    await who(page).getByRole("button", { name: /^Game name/ }).click();
    await page.keyboard.press("Escape");
    await expect(who(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "+ New" }).click();
    await expect(what(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(url);
    expect(await page.evaluate(() => "stillHere" in window), "the page was never reloaded").toBe(true);
    expect(loads, "nor the game").toEqual([]);

    await page.reload();
    await expect(cell(page, me, 1)).toHaveAccessibleName(`${me}, Round 1: 47`);
  });

  async function openWho(page: Page) {
    await page.getByRole("button", { name: "+ New" }).click();
    await what(page).getByRole("button", { name: /^Score sheet/ }).click();
    await expect(who(page).getByRole("button", { name: /^Start/ })).toBeVisible();
  }
  async function fill(page: Page) {
    await who(page).getByRole("button", { name: /^Game name/ }).click();
    await who(page).getByRole("textbox", { name: "Game name" }).fill("Rummy");
    await page.keyboard.press("Enter");
    await who(page).getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("dialog", { name: "Add a name" }).getByRole("textbox").fill("Lou");
    await page.keyboard.press("Enter");
    await expectFilled(page);
  }
  async function expectFilled(page: Page) {
    await expect(who(page).getByRole("button", { name: "Game name: Rummy" })).toBeVisible();
    await expect(who(page).getByRole("button", { name: "Start \u00b7 2 playing" })).toBeVisible();
    await expect(page.getByTestId("sheet-preview")).toContainText("Lou");
  }
  async function expectFresh(page: Page) {
    await expect(who(page).getByRole("button", { name: "Game name: Score sheet" })).toBeVisible();
    await expect(who(page).getByRole("button", { name: "Start \u00b7 1 playing" })).toBeVisible();
    await expect(who(page).getByText("Lou", { exact: true })).toHaveCount(0);
  }
  const closed = (page: Page) => expect(page.getByRole("dialog")).toHaveCount(0);

  test("choosing a game always starts fresh", async ({ page }) => {
    await page.goto("/you");
    await openWho(page);
    await fill(page);
    await who(page).getByRole("button", { name: "Back" }).click();
    await what(page).getByRole("button", { name: /^Score sheet/ }).click();
    await expectFresh(page);

    await fill(page);
    await page.keyboard.press("Escape");
    await closed(page);
    await openWho(page);
    await expectFresh(page);
  });

  test("a refresh and the forward button keep what was there", async ({ page }) => {
    await page.goto("/you");
    await openWho(page);
    await fill(page);
    await page.reload();
    await expectFilled(page);
    await page.goBack();
    await expect(what(page)).toBeVisible();
    await page.goForward();
    await expectFilled(page);
    await page.keyboard.press("Escape");
    await closed(page);
  });

  test("forward after Escape finds it, and after Cancel doesn't, from either step", async ({ page }) => {
    await page.goto("/you");
    await openWho(page);
    await fill(page);
    const forwardToWho = async () => {
      await closed(page);
      await page.goForward();
      await expect(what(page)).toBeVisible();
      await page.goForward();
    };
    await page.keyboard.press("Escape");
    await forwardToWho();
    await expectFilled(page);
    await who(page).getByRole("button", { name: "Cancel" }).click();
    await forwardToWho();
    await expectFresh(page);

    await fill(page);
    await who(page).getByRole("button", { name: "Back" }).click();
    await what(page).getByRole("button", { name: "Cancel" }).click();
    await forwardToWho();
    await expectFresh(page);
  });

  test("a click outside does nothing on either step, and still closes a smaller sheet", async ({ page }) => {
    const outside = () => page.mouse.click(1300, 780);
    await page.goto("/you");
    await page.getByRole("button", { name: "+ New" }).click();
    await expect(what(page).getByRole("button", { name: /^Score sheet/ })).toBeVisible();
    await outside();
    await what(page).getByRole("button", { name: /^Score sheet/ }).click();
    await fill(page);
    await outside();
    await expectFilled(page);
    await who(page).getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Add a name" })).toBeVisible();
    await outside();
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await expectFilled(page);
  });

  test("in a short window the middle scrolls and the buttons stay", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 480 });
    // With no crew, so it's as tall whoever is signed in.
    await page.goto("/#start.who.blank_sheet.none");
    await who(page).getByText("Tap to name it").waitFor();
    await expect(who(page).getByRole("button", { name: "Cancel" })).toBeInViewport({ ratio: 1 });
    await expect(who(page).getByRole("button", { name: /^(Start|Pick)/ })).toBeInViewport({ ratio: 1 });
    const lowest = page.getByTestId("sheet-preview").getByText("2", { exact: true });
    await expect(lowest).not.toBeInViewport();
    await lowest.scrollIntoViewIfNeeded();
    await expect(lowest).toBeInViewport({ ratio: 1 });
    await expect(who(page).getByRole("button", { name: "Cancel" })).toBeInViewport({ ratio: 1 });
  });
});
