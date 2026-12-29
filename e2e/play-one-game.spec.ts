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
  await page.getByRole("button", { name: /^Blank sheet/ }).click();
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
  await page.getByRole("button", { name: /^Finish Lou wins with 39/ }).click();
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

test("Finish on the sheet between rounds asks first, and Low wins is said when it's on (P2-21)", async ({ page }) => {
  await page.goto("/");
  const gameId = crypto.randomUUID();
  const setup = { name: "Hearts", players: ["Mom", "Dad"].map((name, seat) => ({ id: crypto.randomUUID(), name, seat })) };
  await call(page, "play.start", { gameId, crewId: null, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup });
  await page.goto(`/game/${gameId}`);
  const finish = page.getByRole("button", { name: "Finish", exact: true });
  await enter(page, "12");
  await expect(finish, "Dad is still to go").toHaveCount(0);
  await enter(page, "31");
  await expect(finish).toBeVisible();
  await expect(page.getByText("Low wins")).toHaveCount(0);

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("radio", { name: "Lowest total" }).click();
  await expect(page.getByRole("button", { name: /^Finish Mom wins with 12/ })).toBeVisible();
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
  await ask.getByRole("button", { name: "Finish", exact: true }).click();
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
  await page.getByRole("button", { name: /^Finish Julie wins with 75/ }).click();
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

const what = (page: Page) => page.getByRole("dialog", { name: "What are you playing?" });
const who = (page: Page) => page.getByRole("dialog", { name: "Who\u2019s playing" });

test("+ Start on a phone: back goes a step at a time, a refresh keeps it, and Start leaves nothing to go back to", async ({ page }) => {
  await page.goto("/you");
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL("/");
  await page.getByRole("button", { name: "Keep score", exact: true }).click();
  await expect(what(page)).toHaveCSS("width", "390px");
  await expect(what(page)).toHaveCSS("height", "844px");
  await what(page).getByRole("button", { name: /^Blank sheet/ }).click();
  await page.reload();
  await expect(who(page).getByRole("button", { name: "Cancel" })).toBeVisible();
  await page.goBack();
  await expect(what(page)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL("/");

  await page.getByRole("button", { name: "Keep score", exact: true }).click();
  await what(page).getByRole("button", { name: /^Blank sheet/ }).click();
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
    await what(page).getByRole("button", { name: /^Blank sheet/ }).click();
    await who(page).getByRole("button", { name: /^Start/ }).click();
    await expect(page.getByLabel("Keypad")).toBeVisible();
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
    await what(page).getByRole("button", { name: /^Blank sheet/ }).click();
    await who(page).getByRole("button", { name: "Back" }).click();
    await what(page).getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(url);
    await expect(cell(page, me, 1)).toHaveAccessibleName(`${me}, Round 1: 47`);

    // The other ways out, from either step. A second Escape doesn't leave the game.
    await page.getByRole("button", { name: "+ New" }).click();
    await what(page).getByRole("button", { name: /^Blank sheet/ }).click();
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
    await what(page).getByRole("button", { name: /^Blank sheet/ }).click();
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
    await expect(who(page).getByRole("button", { name: "Game name: Blank sheet" })).toBeVisible();
    await expect(who(page).getByRole("button", { name: "Start \u00b7 1 playing" })).toBeVisible();
    await expect(who(page).getByText("Lou", { exact: true })).toHaveCount(0);
  }
  const closed = (page: Page) => expect(page.getByRole("dialog")).toHaveCount(0);

  test("choosing a game always starts fresh", async ({ page }) => {
    await page.goto("/you");
    await openWho(page);
    await fill(page);
    await who(page).getByRole("button", { name: "Back" }).click();
    await what(page).getByRole("button", { name: /^Blank sheet/ }).click();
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
    await expect(what(page).getByRole("button", { name: /^Blank sheet/ })).toBeVisible();
    await outside();
    await what(page).getByRole("button", { name: /^Blank sheet/ }).click();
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
