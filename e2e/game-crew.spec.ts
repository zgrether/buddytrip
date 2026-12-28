import { expect, test, type Page } from "@playwright/test";
import { GAME_CREW_WORD, NEW_CREW_WORD, YOUR_GAMES_WORD } from "../src/lib/vocabulary";
import { call, database as admin, PHONE } from "./twoPhones";
import { deleteTestCrew } from "../src/__tests__/helpers/sweepLeakedCrews";

/** Your games, a game into a crew, and a crew from a game (GAME_LOOP.md section 5b), as someone with none to begin with. */
test.use({ viewport: PHONE, storageState: { cookies: [], origins: [] } });

const logins: string[] = [];
test.afterAll(async () => {
  for (const id of logins) {
    const { data } = await admin.from("people").select("crew_id").eq("account_id", id);
    for (const { crew_id } of data ?? []) await deleteTestCrew(admin, crew_id);
    await admin.auth.admin.deleteUser(id);
  }
});
/** Someone new, signed in. */
async function newPerson(page: Page, name: string): Promise<string> {
  const email = `game-crew-${crypto.randomUUID().slice(0, 8)}@example.com`;
  const password = crypto.randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  logins.push(data.user.id);
  await admin.from("accounts").update({ display_name: name }).eq("id", data.user.id);
  await page.goto("/login");
  await page.getByRole("button", { name: "Use a password" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("link", { name: "You" }).first()).toBeVisible();
  return email;
}
/** A finished sheet of mine, in no crew. Whoever is first wins. */
async function finished(page: Page, names: string[], name: string | null = null) {
  const gameId = crypto.randomUUID();
  const players = names.map((name, seat) => ({ id: crypto.randomUUID(), name, seat, isMe: name === "Zed" }));
  await call(page, "play.start", { gameId, crewId: null, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { name, players } });
  for (const [i, p] of players.entries()) await call(page, "play.setScore", { gameId, playerId: p.id, label: "1", value: 50 - i, enteredAt: new Date().toISOString() });
  await call(page, "play.finish", { gameId });
  return { gameId, players };
}
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const crewDot = (page: Page, name: string) => page.getByRole("banner").getByRole("img", { name });

test("a crew from a game, once however often it's sent, and the next game goes in it", async ({ page }) => {
  await newPerson(page, "Zed");
  const first = await finished(page, ["Sam", "Zed", "Alex"], "Scrabble");
  await page.goto(`/game/${first.gameId}`);
  await expect(page.getByRole("heading", { name: "Make a crew with Sam and Alex?" })).toBeVisible();
  await button(page, GAME_CREW_WORD.make).click();

  const layer = page.getByRole("dialog", { name: NEW_CREW_WORD.title });
  await expect(layer.getByLabel("Name", { exact: true })).toHaveValue("Scrabble night");
  await layer.getByRole("radio", { name: "purple" }).click();
  await layer.getByText("Default").click();
  await page.getByRole("radio", { name: "Spade" }).click();
  await expect(layer.getByText("Spade")).toBeVisible();
  await expect(layer.getByText(NEW_CREW_WORD.hint)).toBeVisible();
  await expect(button(page, NEW_CREW_WORD.make), "a crew of one").toBeDisabled();
  await layer.getByRole("button", { name: "Sam" }).click();
  const sam = page.getByRole("dialog", { name: "Sam" });
  await sam.getByLabel("Email").fill(`sam-${crypto.randomUUID().slice(0, 8)}@example.com`);
  await sam.getByRole("radio", { name: "Admin" }).click();
  await button(page, "Save").click();
  await expect(layer.getByRole("button", { name: /^Sam/ })).toContainText("Admin");
  await expect(layer.getByText(NEW_CREW_WORD.hint), "Alex still has none").toBeVisible();

  let sent = 0;
  await page.route("**/api/trpc/gameCrew.make**", async (route) => {
    await route.fetch();
    sent++;
    await route.abort();
  }, { times: 1 });
  await button(page, NEW_CREW_WORD.make).click();
  await expect(layer.getByRole("alert")).toBeVisible();
  expect(sent).toBe(1);
  await button(page, NEW_CREW_WORD.make).click();
  await expect(crewDot(page, "Scrabble night")).toBeVisible();
  await expect(layer).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Sam won" })).toBeVisible();
  const crews = await call<{ id: string; name: string }[]>(page, "crews.mine", null, true);
  expect(crews.map((c) => c.name)).toEqual(["Scrabble night"]);
  const game = await call<{ crewId: string; players: { name: string; personId: string | null }[] }>(page, "play.get", { gameId: first.gameId }, true);
  expect(game.crewId).toBe(crews[0].id);
  expect(game.players.map((p) => [p.name, !!p.personId])).toEqual([["Sam", true], ["Zed", true], ["Alex", false]]);

  // Capitals and spaces at the ends don't count.
  const next = await finished(page, ["Zed", "sam"]);
  await page.goto(`/game/${next.gameId}`);
  await expect(page.getByRole("heading", { name: "Add it to Scrabble night?" })).toBeVisible();
  await expect(page.getByText("Zed and sam are both in that crew.")).toBeVisible();
  await button(page, GAME_CREW_WORD.add).click();
  await expect(crewDot(page, "Scrabble night")).toBeVisible();
  await expect(button(page, GAME_CREW_WORD.add)).toHaveCount(0);

  // Not now is for good.
  const last = await finished(page, ["Zed", "Sam"]);
  await page.goto(`/game/${last.gameId}`);
  await button(page, GAME_CREW_WORD.notNow).click();
  await expect(button(page, GAME_CREW_WORD.notNow)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Zed won" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(button(page, GAME_CREW_WORD.notNow)).toHaveCount(0);
});

test("a match of golf into a crew by the dashed dot, with who's who", async ({ page }) => {
  await newPerson(page, "Zed");
  const { id: crewId } = await call<{ id: string }>(page, "crews.create", { name: "Test Crew" });
  for (const name of ["Mom", "Dad", "Kate"]) await call(page, "people.add", { crewId, name, email: `${name.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@example.com` });
  const gameId = crypto.randomUUID();
  const [g1, g2, matchId, ...seats] = Array.from({ length: 7 }, () => crypto.randomUUID());
  const players = ["Zed", "Mom", "Daddy", "Lou"].map((name, i) => ({ id: seats[i], name, seat: i, isMe: i === 0, groupId: i < 2 ? g1 : g2 }));
  await call(page, "play.start", {
    gameId, crewId: null, gameTypeId: "gtt_match_play",
    setup: {
      entryMode: "outcome", scorecardSchema: { units: { count: 9, labels: Array.from({ length: 9 }, (_, i) => String(i + 1)) } },
      groups: [{ id: g1 }, { id: g2 }], players, matches: [{ id: matchId, number: 1, aGroupId: g1, bGroupId: g2 }],
    },
  });
  for (const hole of [1, 2, 3, 4, 5]) await call(page, "play.setHole", { gameId, enteredAt: new Date().toISOString(), matchId, hole, result: "side_a" });
  await call(page, "play.finish", { gameId });

  await page.goto(`/game/${gameId}`);
  await expect(page.getByRole("heading", { name: "Zed and Mom won" })).toBeVisible();
  await button(page, GAME_CREW_WORD.dot).click();
  const which = page.getByRole("dialog", { name: GAME_CREW_WORD.which });
  await which.getByRole("radio", { name: /Test Crew/ }).click();
  await expect(which.getByRole("radio", { name: /Test Crew/ })).toContainText("Daddy and Lou aren\u2019t in it");
  await which.getByRole("button", { name: /^Daddy/ }).click();
  await page.getByRole("dialog", { name: "Who is Daddy?" }).getByRole("button", { name: "Dad" }).click();
  await expect(which.getByRole("button", { name: /^Daddy/ })).toContainText("Dad");
  await expect(which.getByRole("button", { name: /^Lou/ })).toContainText(GAME_CREW_WORD.justAName);
  await button(page, "Add to Test Crew").click();

  await expect(crewDot(page, "Test Crew")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Zed and Mom won" })).toBeVisible();
  await page.goto("/you");
  await page.getByRole("button", { name: /^Your games/ }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Zed and Mom won 5&4 \u00b7 Test Crew" })).toBeVisible();
  await expect(page.getByRole("radiogroup"), "one filter is no filter").toHaveCount(0);
  await expect(page.getByRole("listitem")).toHaveCount(1);
});

test("Home's All games, a filter, and back to where the list was", async ({ page }) => {
  await newPerson(page, "Zed");
  await finished(page, ["Zed", "Mom"], "One");
  await finished(page, ["Zed", "Mom"], "Two");
  await finished(page, ["Zed", "Mom"], "Three");
  await page.goto("/");
  await expect(page.getByText("Three", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "All games" })).toHaveCount(0);
  const { id: crewId } = await call<{ id: string }>(page, "crews.create", { name: "Test Crew" });
  const four = await finished(page, ["Zed", "Kate"], "Four");
  await call(page, "gameCrew.put", { gameId: four.gameId, crewId, seats: [] });
  await page.goto("/");
  await page.getByRole("link", { name: "All games" }).click();
  await expect(page).toHaveURL("/you/games");
  await expect(page.getByRole("heading", { name: YOUR_GAMES_WORD.month(new Date()) })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(4);
  await page.getByRole("radio", { name: "No crew" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(3);
  await page.getByRole("link", { name: /^One/ }).click();
  await expect(page.getByRole("heading", { name: "Zed won" })).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL("/you/games");
  await expect(page.getByRole("radio", { name: "No crew" })).toBeChecked();
});
