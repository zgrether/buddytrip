import { expect, test, type Page } from "@playwright/test";
import { CREWS_WORD, GAME_CREW_WORD, NEW_CREW_WORD } from "../src/lib/vocabulary";
import { finished, newPerson, removeThem } from "./someoneNew";
import { call, PHONE } from "./twoPhones";

/** The Crews tab, a crew's page and who can see a game (CREW_PAGES.md, part 2), as someone with no crew to begin with. */
test.use({ viewport: PHONE, storageState: { cookies: [], origins: [] } });
removeThem();

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole("tab", { name });
const email = (who: string) => `${who.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@example.com`;
async function crewOf(page: Page, name: string, ...people: string[]) {
  const { id } = await call<{ id: string }>(page, "crews.create", { name, people: people.map((name) => ({ name, email: email(name), role: "member" })) });
  return id;
}
const put = (page: Page, gameId: string, crewId: string) => call(page, "gameCrew.put", { gameId, crewId, seats: [] });

test("a new crew from the Crews tab, and a game started on its page", async ({ page }) => {
  await newPerson(page, "Zed");
  await page.getByRole("link", { name: "Crews" }).first().click();
  await expect(page.getByRole("heading", { name: CREWS_WORD.none })).toBeVisible();
  await button(page, "+ New crew").click();
  const layer = page.getByRole("dialog", { name: NEW_CREW_WORD.title });
  await expect(button(page, NEW_CREW_WORD.make), "no name").toBeDisabled();
  await layer.getByLabel("Name", { exact: true }).fill("Thursday cards");
  await expect(button(page, NEW_CREW_WORD.make), "a name is enough: the rest can come by the link").toBeEnabled();
  await button(page, "+ Add someone").click();
  const person = page.getByRole("dialog", { name: "Add someone" });
  await person.getByLabel(NEW_CREW_WORD.nameHere, { exact: true }).fill("Sam");
  await person.getByLabel("Email").fill(email("Sam"));
  await button(page, "Save").click();
  // Added by mistake, and taken out again. A new person's sheet has nothing to take out.
  await button(page, "+ Add someone").click();
  await expect(button(page, NEW_CREW_WORD.remove)).toHaveCount(0);
  await person.getByLabel(NEW_CREW_WORD.nameHere, { exact: true }).fill("Kim");
  await person.getByLabel("Email").fill(email("Kim"));
  await button(page, "Save").click();
  await layer.getByRole("button", { name: /^Kim/ }).click();
  const kim = page.getByRole("dialog", { name: "Kim" });
  const role = (name: string) => kim.getByRole("radio", { name }).click();
  await expect(button(page, "Save"), "nothing to save yet").toBeDisabled();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/new-crew-person.png` });
  await role("Admin");
  await expect(button(page, "Save")).toBeEnabled();
  await page.mouse.click(5, 5);
  await expect(kim, "a stray tap doesn't lose it").toBeVisible();
  await role("Member");
  await expect(button(page, "Save"), "put back").toBeDisabled();
  await role("Admin");
  await kim.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(kim).toHaveCount(0);
  await layer.getByRole("button", { name: /^Kim/ }).click();
  await expect(kim.getByRole("radio", { name: "Member" }), "Cancel saved nothing").toBeChecked();
  await button(page, NEW_CREW_WORD.remove).click();
  await expect(layer.getByText("Kim")).toHaveCount(0);
  await expect(layer.getByText(/invite|email/i), "nothing is sent yet, and it doesn't say so").toHaveCount(0);

  // The answer is lost on the way back: sent again, it's the same crew.
  await page.route("**/api/trpc/crews.create**", async (route) => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  await button(page, NEW_CREW_WORD.make).click();
  await expect(layer.getByRole("alert")).toBeVisible();
  await button(page, NEW_CREW_WORD.make).click();
  // It opens where the rest are brought in, and back is the crew's page.
  await expect(page.getByRole("heading", { name: "Members \u00b7 2" })).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByText(CREWS_WORD.quiet)).toBeVisible();
  expect((await call<{ name: string }[]>(page, "crews.mine", null, true)).map((c) => c.name)).toEqual(["Thursday cards"]);

  await button(page, `+ ${CREWS_WORD.keepScore}`).click();
  await page.getByRole("button", { name: /^Score sheet/ }).click();
  await expect(page.getByText(GAME_CREW_WORD.sees("Thursday cards"))).toBeVisible();
  await page.getByRole("button", { name: "Sam" }).first().click();
  await button(page, /^Start/).click();
  await expect(page.getByLabel("Keypad")).toBeVisible();

  for (const key of ["5", "Next"]) await page.getByLabel("Keypad").getByRole("button", { name: key, exact: true }).click();

  // The crew's dot says who can see it, and goes there. The game is on.
  await page.getByRole("banner").getByRole("button", { name: "Thursday cards" }).click();
  await expect(page.getByRole("dialog").getByText(GAME_CREW_WORD.sees("Thursday cards"))).toBeVisible();
  await button(page, GAME_CREW_WORD.goTo("Thursday cards")).click();
  await expect(tab(page, "Current")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("main").getByText("Score sheet").first()).toBeVisible();
  await page.getByRole("banner").getByRole("link", { name: "Back" }).click();
  await expect(page.getByRole("link", { name: /Thursday cards/ })).toContainText("Sam \u00b7 played today");
});

test("Stats and History, a game from it and back to the same tab", async ({ page }) => {
  await newPerson(page, "Zed");
  const crewId = await crewOf(page, "Family", "Mom");
  for (const [names, name] of [[["Zed", "Mom"], "Hearts"], [["Steve", "Lou"], "Rummy"]] as const) await put(page, (await finished(page, [...names], name)).gameId, crewId);
  await page.goto(`/crews/${crewId}/stats`);
  await expect(page.getByRole("row", { name: /^Zed/ })).toContainText(/1\s*1/);
  await tab(page, "History").click();
  await expect(page).toHaveURL(`/crews/${crewId}/history`);
  await expect(page.getByRole("radio", { name: "Mine" })).toBeChecked();
  await expect(page.getByText("Hearts")).toBeVisible();
  await expect(page.getByText("Rummy")).toHaveCount(0);
  await page.getByText("Hearts").click();
  await expect(page.getByRole("heading", { name: "Zed won" })).toBeVisible();
  await page.getByRole("banner").getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(`/crews/${crewId}/history`);
  await expect(tab(page, "History")).toHaveAttribute("aria-selected", "true");
});

test("a finished game with everyone but one goes in the crew they have, or a new one instead", async ({ page }) => {
  await newPerson(page, "Zed");
  await crewOf(page, "Family", "Mom", "Dad");
  const { gameId } = await finished(page, ["Mom", "Zed", "Dad", "Steve"], "Scrabble");
  await page.goto(`/game/${gameId}`);
  await expect(page.getByRole("heading", { name: "Add it to Family?" })).toBeVisible();
  await expect(page.getByText(GAME_CREW_WORD.staysGuest("Steve"))).toBeVisible();
  await button(page, GAME_CREW_WORD.makeInstead).click();
  const layer = page.getByRole("dialog", { name: NEW_CREW_WORD.title });
  await expect(layer.getByLabel("Name", { exact: true })).toHaveValue("Scrabble night");
  await layer.getByRole("button", { name: "Back" }).click();
  await expect(layer).toHaveCount(0);
  await button(page, GAME_CREW_WORD.add).click();
  await expect(page.getByRole("banner").getByRole("button", { name: "Family" })).toBeVisible();
  const game = await call<{ players: { name: string; personId: string | null }[] }>(page, "play.get", { gameId }, true);
  expect(game.players.map((p) => [p.name, !!p.personId])).toEqual([["Mom", true], ["Zed", true], ["Dad", true], ["Steve", false]]);
});
