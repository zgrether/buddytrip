import { expect, test, type Page } from "@playwright/test";

/** The loop (GAME_LOOP.md section 10): start, score, finish, open later, correct, play again, on a phone. */
test.use({ viewport: { width: 390, height: 844 } });

const cell = (page: Page, name: string, round: number) => page.getByRole("gridcell", { name: new RegExp(`^${name}, Round ${round}:`) });
const total = (page: Page, name: string) => page.getByRole("gridcell", { name: new RegExp(`^${name}: `) });
async function enter(page: Page, digits: string) {
  for (const key of [...digits, "Next"]) await page.getByLabel("Keypad").getByRole("button", { name: key, exact: true }).click();
}

test("one game, from the + to playing it again", async ({ page }) => {
  const game = `Loop ${Date.now()}`;
  await page.goto("/");
  await page.getByRole("link", { name: "Keep score", exact: true }).click();
  await page.getByRole("link", { name: /^Blank sheet/ }).click();
  await page.getByRole("button", { name: /^Game name/ }).click();
  await page.getByRole("textbox", { name: "Game name" }).fill(game);
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Lou");
  await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: /^Start/ }).click();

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
