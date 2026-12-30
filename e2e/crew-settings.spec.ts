import { expect, test, type Page } from "@playwright/test";
import { ARCHIVED_CREWS_WORD, CREW_SETTINGS_WORD, CREWS_WORD, FINISHED_WORD, SHEET_WORD } from "../src/lib/vocabulary";
import { call, cell, database, newGame, openLive, PHONE, press, putAway, score, traffic, twoPhones, type TwoPhones } from "./twoPhones";

/** A crew's settings, archiving and deleting (CREW_PAGES.md, part 3): Ann runs the crew, and Bob's phone is told. */

let phones: TwoPhones;
test.beforeEach(async ({ browser }) => {
  phones = await twoPhones(browser);
});
test.afterEach(() => putAway(phones));

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const nameOf = async ({ ann, crewId }: TwoPhones) => (await call<{ name: string }>(ann, "crews.get", { crewId }, true)).name;
/** The color its dot is drawn in, wherever `within` has one. */
const dot = (page: Page, within: string) => page.locator(within).locator("span.rounded-full[class*='bg-']").first();
async function end(page: Page, how: string, action: string) {
  await button(page, new RegExp(`^${CREW_SETTINGS_WORD.end}`)).click();
  await page.getByRole("radio", { name: new RegExp(`^${how}`) }).click();
  await button(page, action).click();
}

test("a new color and name reach an open game, and archiving reaches the crew's page", async () => {
  const { ann, bob, crewId } = phones;
  const name = await nameOf(phones);
  const { gameId } = await newGame(phones);
  await openLive(bob, gameId);
  const asked = traffic(bob);
  await expect(dot(bob, "header")).toHaveClass(/bg-crew-default/);

  await ann.goto(`/crews/${crewId}/stats`);
  await ann.getByRole("link", { name: CREW_SETTINGS_WORD.gear }).click();
  await ann.getByRole("radio", { name: "blue" }).click();
  await expect(dot(bob, "header")).toHaveClass(/bg-crew-blue/);
  await ann.getByLabel("Name", { exact: true }).fill(`${name} renamed`);
  await ann.getByLabel("Name", { exact: true }).press("Enter");
  await expect(bob.getByRole("banner").getByRole("button", { name: `${name} renamed` })).toBeVisible();
  expect(asked, "Bob's phone asked for nothing").toEqual([]);
  // Emptied, the name comes back.
  await ann.getByLabel("Name", { exact: true }).fill("  ");
  await ann.getByLabel("Name", { exact: true }).press("Enter");
  await expect(ann.getByLabel("Name", { exact: true })).toHaveValue(`${name} renamed`);
  await ann.getByRole("banner").getByRole("link", { name: "Back" }).click();
  await expect(ann, "to the tab it was opened from").toHaveURL(`/crews/${crewId}/stats`);
  await ann.reload();
  await expect(dot(ann, "header")).toHaveClass(/bg-crew-blue/);

  // Bob's on the crew's page when it's archived. His game goes on.
  await bob.goto(`/crews/${crewId}`);
  await expect(bob.getByRole("tab", { name: "Current" })).toBeVisible();
  await expect(bob.getByRole("link", { name: CREW_SETTINGS_WORD.gear }), "not an admin").toHaveCount(0);
  await bob.waitForTimeout(3000);
  await ann.getByRole("link", { name: CREW_SETTINGS_WORD.gear }).click();
  await button(ann, new RegExp(`^${CREW_SETTINGS_WORD.end}`)).click();
  await expect(ann.getByText("1 game is still on. It can be scored to the end.")).toBeVisible();
  await button(ann, CREW_SETTINGS_WORD.keepDo).click();
  for (const page of [ann, bob]) {
    await expect(page.getByText(ARCHIVED_CREWS_WORD.readOnly)).toBeVisible();
    await expect(dot(page, "header")).toHaveClass(/bg-band-quiet/);
    await expect(page.getByRole("tab", { name: "Current" }), "a game is still on").toBeVisible();
    await expect(page.getByRole("link", { name: CREW_SETTINGS_WORD.gear })).toHaveCount(0);
  }
  await expect(button(bob, ARCHIVED_CREWS_WORD.bringBack)).toHaveCount(0);
  await bob.goto(`/game/${gameId}`);
  await score(bob, "Bob", 1, "7");
  await expect.poll(async () => (await database.from("score_entries").select("value").eq("game_id", gameId)).data).toEqual([{ value: 7 }]);

  await button(ann, ARCHIVED_CREWS_WORD.bringBack).click();
  await expect(ann.getByRole("link", { name: CREW_SETTINGS_WORD.gear })).toBeVisible();
  await expect(dot(ann, "header")).toHaveClass(/bg-crew-blue/);
});

test("a crew deleted during a game closes it, and what wasn't sent is lost", async () => {
  const { ann, bob, crewId } = phones;
  const name = await nameOf(phones);
  const { gameId } = await newGame(phones);
  await openLive(bob, gameId);
  // Bob's score can't get out.
  await bob.route("**/api/trpc/play.setScore**", (route) => route.abort());
  await score(bob, "Bob", 1, "7");
  const kept = () => bob.evaluate((id) => Object.keys(localStorage).filter((k) => k.endsWith(id)).length, gameId);
  expect(await kept()).toBe(1);

  await ann.goto(`/crews/${crewId}/settings`);
  await end(ann, CREW_SETTINGS_WORD.delete, CREW_SETTINGS_WORD.deleteDo);
  await expect(ann).toHaveURL("/crews/archived");
  await expect(bob.getByText(SHEET_WORD.gone)).toBeVisible();
  await expect.poll(kept).toBe(0);
  await bob.goto(`/crews/${crewId}`);
  await expect(bob.getByRole("heading", { name: CREWS_WORD.gone })).toBeVisible();

  // Restored, it's there again on the page that said it was gone.
  const row = ann.getByRole("listitem").filter({ hasText: name });
  await row.getByRole("button", { name: ARCHIVED_CREWS_WORD.restore, exact: true }).click();
  await expect(row).toHaveCount(0);
  await expect(bob.getByRole("heading", { name })).toBeVisible();
  await bob.unroute("**/api/trpc/play.setScore**");
  await bob.goto(`/game/${gameId}`);
  await expect(bob.getByRole("grid", { name: "Scores" })).toBeVisible();
  await bob.waitForTimeout(1500);
  expect((await database.from("score_entries").select("value").eq("game_id", gameId)).data, "not sent after all").toEqual([]);
});

test("a crew deleted while it's open says so: to a member, to an admin who can restore it, and once it's gone for good", async () => {
  const { ann, bob, crewId } = phones;
  const name = await nameOf(phones);
  const says = (page: Page) => page.getByRole("heading", { name: CREWS_WORD.deleted(name) });
  const restore = (page: Page) => button(page, ARCHIVED_CREWS_WORD.restore);
  const toCrews = (page: Page) => page.getByRole("link", { name: CREWS_WORD.toCrews });
  // Ann has its settings open on another phone.
  const other = await ann.context().newPage();
  await other.goto(`/crews/${crewId}/settings`);
  await bob.goto(`/crews/${crewId}`);
  await expect(other.getByLabel("Name", { exact: true })).toBeVisible();
  await expect(bob.getByRole("tab", { name: "Current" })).toBeVisible();
  await bob.waitForTimeout(3000);

  await ann.goto("/crews");
  await call(ann, "crews.delete", { crewId });
  await expect(says(bob)).toBeVisible();
  await expect(bob.getByText(CREWS_WORD.deletedLine)).toBeVisible();
  await expect(restore(bob)).toHaveCount(0);
  await expect(says(other)).toBeVisible();
  await expect(other.getByText(CREWS_WORD.deletedAdminLine)).toBeVisible();
  // It still says so once the page has tried to read the crew again.
  await bob.waitForTimeout(3000);
  await expect(says(bob)).toBeVisible();
  await expect(toCrews(bob)).toBeVisible();

  await restore(other).click();
  await expect(other.getByLabel("Name", { exact: true })).toHaveValue(name);
  await expect(bob.getByRole("tab", { name: "Current" })).toBeVisible();

  await other.goto(`/crews/${crewId}`);
  await expect(other.getByRole("tab", { name: "Current" })).toBeVisible();
  await other.waitForTimeout(3000);
  await call(ann, "crews.delete", { crewId });
  await expect(restore(other)).toBeVisible();
  await call(ann, "crews.deleteNow", { crewId });
  await expect(restore(other)).toHaveCount(0);
  await expect(says(other)).toBeVisible();
  await expect(other.getByText(CREWS_WORD.deletedAdminLine)).toHaveCount(0);
  await toCrews(other).click();
  await expect(other).toHaveURL("/crews");
});

test("someone taken out of a crew can't see it, and isn't told it was deleted", async () => {
  const { ann, bob, crewId, people } = phones;
  await bob.goto(`/crews/${crewId}`);
  await expect(bob.getByRole("tab", { name: "Current" })).toBeVisible();
  await bob.waitForTimeout(3000);
  await call(ann, "people.remove", { personId: people.bob });
  await expect(bob.getByRole("heading", { name: CREWS_WORD.gone })).toBeVisible();
  await expect(bob.getByText(/was deleted/)).toHaveCount(0);
});

test("the arrow and the dot are in the same place on a crew's page and its settings, on a phone", async () => {
  const { ann, crewId } = phones;
  await ann.setViewportSize(PHONE);
  const boxes = async (path: string) => {
    await ann.goto(`/crews/${crewId}${path}`);
    const header = ann.getByRole("banner");
    await expect(header.getByRole("heading")).toBeVisible();
    const box = async (what: string) => (await header.locator(what).first().boundingBox())!;
    const [band, title] = [await header.boundingBox(), await header.locator("h1").boundingBox()];
    return { arrow: await box("a[aria-label=Back]"), dot: await box("span.rounded-full"), left: title!.x, top: title!.y, height: band!.height };
  };
  const [page, settings] = [await boxes(""), await boxes("/settings")];
  expect(settings.arrow).toEqual(page.arrow);
  expect(settings.dot).toEqual(page.dot);
  expect(settings.left).toBe(page.left);
  // The strip is 5px, then 6 and the 54px row on both. Under it: 8 and the 44px tabs, or 6 and a 1px line.
  expect([page.dot.y, page.height, settings.height]).toEqual([5 + 6 + (54 - 40) / 2, 5 + 6 + 54 + 8 + 44, 5 + 6 + 54 + 6 + 1]);
});

/** Every "wasn't saved" this page shows from now on, however briefly. */
async function toldUnsaved(page: Page) {
  await page.evaluate(() => {
    const told: string[] = ((window as unknown as { told: string[] }).told = []);
    new MutationObserver(() => {
      const said = /[^.]*(wasn.t|weren.t) saved[^.]*/.exec(document.body.innerText);
      if (said) told.push(said[0]);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  return () => page.evaluate(() => (window as unknown as { told: string[] }).told);
}

for (const since of ["was still on", "was finished too"]) {
  test(`a phone that missed it closes on the first refused score, when the game ${since}`, async () => {
    const { ann, bob, crewId } = phones;
    // Bob's phone never hears anything.
    await bob.routeWebSocket(/realtime/, () => {});
    const { gameId, seats } = await newGame(phones);
    await call(ann, "play.setScore", { gameId, playerId: seats.ann, label: "1", value: 3, enteredAt: new Date(Date.now() - 60_000).toISOString() });
    await bob.goto(`/game/${gameId}`);
    await expect(cell(bob, "Bob", 1)).toBeVisible();
    const told = await toldUnsaved(bob);
    if (since === "was finished too") await call(ann, "play.finish", { gameId });
    await call(ann, "crews.delete", { crewId });
    await score(bob, "Bob", 1, "7");
    await expect(bob.getByText(SHEET_WORD.gone)).toBeVisible();
    expect(await told(), "it isn't called finished").toEqual([]);
  });
}

test("Save with a score only typed closes it too, and finishes nothing", async () => {
  const { ann, crewId } = phones;
  await ann.routeWebSocket(/realtime/, () => {});
  const { gameId, seats } = await newGame(phones);
  await call(ann, "play.setScore", { gameId, playerId: seats.ann, label: "1", value: 10, enteredAt: new Date(Date.now() - 60_000).toISOString() });
  await call(ann, "play.finish", { gameId });
  await call(ann, "play.reopen", { gameId });
  await ann.goto(`/game/${gameId}`);
  await cell(ann, "Ann", 1).click();
  await press(ann, "3", "0");
  const told = await toldUnsaved(ann);
  let finishes = 0;
  ann.on("request", (r) => void (r.url().includes("play.finish") && finishes++));
  await call(ann, "crews.delete", { crewId });
  await button(ann, "Save scoring changes").click();
  await expect(ann.getByText(SHEET_WORD.gone)).toBeVisible();
  expect([await told(), finishes]).toEqual([[], 0]);
});

test("Archived crews: opened, deleted, and everything deleted now", async () => {
  const { ann, bob, crewId } = phones;
  const name = await nameOf(phones);
  const { gameId } = await newGame(phones, "Hearts");
  await database.from("games").update({ status: "complete", finished_at: new Date().toISOString(), started_at: new Date().toISOString() }).eq("id", gameId);
  await bob.goto(`/game/${gameId}`);
  await expect(button(bob, FINISHED_WORD.again)).toBeEnabled();
  await call(ann, "crews.archive", { crewId });

  await bob.goto("/crews");
  await bob.getByRole("link", { name: /^Archived crews/ }).click();
  await bob.getByRole("link", { name: new RegExp(name) }).click();
  await expect(bob.getByText(ARCHIVED_CREWS_WORD.readOnly)).toBeVisible();
  await expect(bob.getByRole("tab"), "nothing is on").toHaveText(["Stats", "History"]);
  await expect(button(bob, "Keep score")).toHaveCount(0);
  // Its settings aren't there to be typed in either.
  await bob.goto(`/crews/${crewId}/settings`);
  await expect(bob).toHaveURL(`/crews/${crewId}`);
  // Play again comes with the game, not with the sheet drawn while it's read.
  await Promise.all([bob.waitForResponse(/play\.get/), bob.goto(`/game/${gameId}`)]);
  await expect(bob.getByRole("banner").getByRole("button", { name })).toBeVisible();
  await bob.waitForTimeout(500);
  await expect(button(bob, FINISHED_WORD.again)).toHaveCount(0);

  await ann.goto("/crews/archived");
  await ann.getByRole("link", { name: new RegExp(name) }).click();
  await button(ann, ARCHIVED_CREWS_WORD.delete).click();
  await expect(ann.getByText("Deletes its 1 game for everyone. An admin can restore it for 30 days.")).toBeVisible();
  await button(ann, CREW_SETTINGS_WORD.deleteDo).click();
  await expect(ann).toHaveURL("/crews/archived");
  const row = ann.getByRole("listitem").filter({ hasText: name });
  await expect(row).toContainText(/Deleted .+ restore until /);
  await row.getByRole("button", { name: ARCHIVED_CREWS_WORD.deleteNow }).click();
  await expect(row.getByText(ARCHIVED_CREWS_WORD.deleteNowLine)).toBeVisible();
  await row.getByRole("button", { name: ARCHIVED_CREWS_WORD.deleteNowDo }).click();
  await expect(row).toHaveCount(0);
  const { data } = await database.from("crews").select("deleted_at").eq("id", crewId);
  expect(data!.every((c) => Date.now() - Date.parse(c.deleted_at) > 29 * 86_400_000), "its 30 days are over").toBe(true);
});

test("a change that isn't saved goes back, and says so", async () => {
  const { ann, crewId } = phones;
  await ann.goto(`/crews/${crewId}/settings`);
  await ann.route("**/api/trpc/crews.update**", (route) => route.abort());
  await ann.getByRole("radio", { name: "pink" }).click();
  await expect(ann.getByRole("alert").filter({ hasText: CREW_SETTINGS_WORD.notSaved })).toBeVisible();
  await expect(dot(ann, "header")).toHaveClass(/bg-crew-default/);
  await expect(ann.getByRole("radio", { name: "default" })).toBeChecked();
});
