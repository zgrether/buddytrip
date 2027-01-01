import { expect, test, type Page } from "@playwright/test";
import { CREW_REFUSAL_WORD, MEMBERS_WORD, PLAYERS_WORD, startWords } from "../src/lib/vocabulary";
import { call, database, putAway, twoPhones, type TwoPhones } from "./twoPhones";

/** Bringing people into a crew (CREW_PAGES.md, part 6): Ann runs it, Bob is a member. */

let phones: TwoPhones;
test.beforeEach(async ({ browser }) => {
  phones = await twoPhones(browser);
  await phones.ann.context().grantPermissions(["clipboard-read", "clipboard-write"]);
});
test.afterEach(() => putAway(phones));

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const row = (page: Page, text: string) => page.getByRole("listitem").filter({ has: page.getByText(text, { exact: true }) });
const sheet = (page: Page) => page.getByRole("dialog");
const shot = async (page: Page, file: string) => void (process.env.SHOTS && (await page.waitForTimeout(300), await page.screenshot({ path: `${process.env.SHOTS}/${file}.png` })));
const copied = async (page: Page) => {
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/^http:\/\/localhost:\d+\/invite\?token=[0-9a-f-]{36}$/);
  return link.split("token=")[1];
};
const invite = async (token: string) => (await database.from("invites").select("kind, person_id, revoked_at").eq("token", token).single().throwOnError()).data;
const open = async (page: Page, crewId: string) => {
  await page.goto(`/crews/${crewId}/members`);
  await expect(page.getByRole("heading", { name: /^Members \u00b7/ })).toBeVisible();
};
/** Someone who was in the crew, with this many finished games. */
async function was({ ann, crewId }: TwoPhones, name: string, games: number, year = 2025) {
  const { id } = await call<{ id: string }>(ann, "people.add", { crewId, name, email: `was-${name.toLowerCase()}@example.com` });
  const at = `${year}-06-01T12:00:00Z`;
  for (let i = 0; i < games; i++) {
    const { data: game } = await database.from("games").insert({ crew_id: crewId, game_type_id: "gtt_generic_card", sheet: "blank_sheet", status: "complete", started_at: at, finished_at: at }).select("id").single().throwOnError();
    await database.from("game_players").insert({ game_id: game.id, seat: 0, person_id: id }).throwOnError();
  }
  await call(ann, "people.remove", { personId: id });
  return id;
}
const fill = async (page: Page, name: string, email: string) => {
  await sheet(page).getByLabel(MEMBERS_WORD.newName).fill(name);
  await sheet(page).getByLabel(MEMBERS_WORD.email).fill(email);
};

test("an admin adds someone, and copies the link that lets them in", async () => {
  const { ann, bob, crewId } = phones;
  await call(bob, "people.suggest", { crewId, name: "Sam", email: "sam@example.com" });
  await open(ann, crewId);
  await shot(ann, "add-members");
  await button(ann, `+ ${MEMBERS_WORD.addSomeone}`).click();
  const add = button(ann, MEMBERS_WORD.add);
  await expect(add).toBeDisabled();
  await shot(ann, "add-empty");
  await fill(ann, "Samuel", "Sam@example.com");
  await expect(sheet(ann).getByText(MEMBERS_WORD.waitsAlready("Sam"))).toBeVisible();
  await expect(add, "they wait for a yes already").toBeDisabled();
  await shot(ann, "add-waits");
  await fill(ann, "Bob 2", "test-planner@buddytrip.app");
  await add.click();
  await expect(sheet(ann).getByText(CREW_REFUSAL_WORD.email_in_crew)).toBeVisible();
  await expect(add, "until it's another email").toBeDisabled();
  await shot(ann, "add-refused");

  await fill(ann, "Jo", "jo@example.com");
  await ann.mouse.click(195, 60);
  await expect(sheet(ann), "a stray tap doesn't lose it").toBeVisible();
  // The browser's own words for this are "Failed to fetch" (#1879).
  await ann.route(/people\.add/, (route) => route.abort());
  await add.click();
  await expect(sheet(ann).getByText("Couldn't save. Try again.")).toBeVisible();
  await shot(ann, "add-unreached");
  await ann.unroute(/people\.add/);
  await expect(sheet(ann).getByText("No account yet.")).toBeVisible();
  await shot(ann, "add-typed");
  await add.click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.added("Jo"))).toBeVisible();
  await expect(sheet(ann).getByLabel(MEMBERS_WORD.newName), "ready for the next one").toHaveValue("");
  await button(ann, MEMBERS_WORD.copyTheirs).click();
  await expect(button(ann, MEMBERS_WORD.copied)).toBeVisible();
  await shot(ann, "add-added");
  const { data: jo } = await database.from("people").select("id, state").eq("crew_id", crewId).eq("name", "Jo").single().throwOnError();
  expect(jo.state).toBe("pending");
  expect(await invite(await copied(ann))).toMatchObject({ kind: "person", person_id: jo.id });
  await expect(sheet(ann).getByText(/we.ll|emailed/i), "nothing says it emails").toHaveCount(0);
  await button(ann, "Done").click();

  // The same link, later, on their own sheet.
  await row(ann, "Jo").getByRole("button").click();
  await button(ann, MEMBERS_WORD.copyTheirs).click();
  await expect(button(ann, MEMBERS_WORD.copied)).toBeVisible();
  expect((await invite(await copied(ann)))?.person_id).toBe(jo.id);
  await shot(ann, "person-link");
  const { data } = await database.from("person_contacts").select("send_state").eq("person_id", jo.id);
  expect(data, "nothing was sent").toEqual([{ send_state: null }]);
  await open(bob, crewId);
  await expect(button(bob, `+ ${MEMBERS_WORD.addSomeone}`)).toHaveCount(0);
});

test("the crew link is copied, and reset", async () => {
  const { ann, crewId } = phones;
  await open(ann, crewId);
  await button(ann, `+ ${MEMBERS_WORD.addSomeone}`).click();
  const copy = button(ann, MEMBERS_WORD.copyLink);
  await ann.route(/crewInvites\.crewLink/, (route) => route.abort());
  await copy.click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.noLink)).toBeVisible();
  await ann.unroute(/crewInvites\.crewLink/);
  await copy.click();
  await expect(button(ann, MEMBERS_WORD.copied)).toBeVisible();
  const first = await copied(ann);
  await button(ann, MEMBERS_WORD.resetLink).click();
  await shot(ann, "link-reset");
  await button(ann, MEMBERS_WORD.reset).click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.resetDone)).toBeVisible();
  await shot(ann, "link-reset-done");
  await copy.click();
  await expect(button(ann, MEMBERS_WORD.copied)).toBeVisible();
  const second = await copied(ann);
  expect(await invite(first)).toMatchObject({ kind: "crew_link", revoked_at: expect.any(String) });
  expect(second).not.toBe(first);
  expect(await invite(second)).toMatchObject({ revoked_at: null });
  // A phone that won't copy shows it instead.
  await ann.evaluate(() => {
    const no = () => Promise.reject(new DOMException("no", "NotAllowedError"));
    Object.defineProperty(navigator, "clipboard", { value: { write: no, writeText: no } });
  });
  await button(ann, MEMBERS_WORD.copied).click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.notCopied)).toBeVisible();
  await expect(sheet(ann).getByRole("textbox", { name: MEMBERS_WORD.copyLink })).toHaveValue(new RegExp(`token=${second}$`));
  await shot(ann, "link-shown");
});

test("a past member comes back as the same person, whichever way they're brought in", async () => {
  const { ann, bob, crewId } = phones;
  const [dad, dave, mike] = [await was(phones, "Dad", 2), await was(phones, "Dave", 1, 2024), await was(phones, "Mike", 1)];
  const now = async (id: string) => (await database.from("people").select("name, state, role").eq("id", id).single().throwOnError()).data;
  await open(ann, crewId);

  // Added by name: the admin says whether it's him.
  await button(ann, `+ ${MEMBERS_WORD.addSomeone}`).click();
  await fill(ann, "dad", "dad@example.com");
  const add = button(ann, MEMBERS_WORD.add);
  await add.click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.isThis("Dad"))).toBeVisible();
  await expect(add, "it's never decided for the admin").toBeDisabled();
  await shot(ann, "add-same");
  await sheet(ann).getByRole("radio", { name: /^Yes/ }).click();
  await add.click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.added("Dad"))).toBeVisible();
  expect(await now(dad)).toEqual({ name: "Dad", state: "pending", role: "member" });
  await button(ann, "Done").click();

  // From Past members.
  await ann.getByRole("link", { name: MEMBERS_WORD.pastLink(2) }).click();
  await expect(row(ann, "Dave")).toContainText("1 game \u00b7 last in 2024");
  await shot(ann, "past");
  await row(ann, "Dave").getByRole("button").click();
  await sheet(ann).getByLabel(MEMBERS_WORD.email).fill("dave@example.com");
  await shot(ann, "past-invite");
  await button(ann, MEMBERS_WORD.invite).click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.backDone("Dave"))).toBeVisible();
  await shot(ann, "past-invited");
  expect((await now(dave)).state).toBe("pending");
  await button(ann, "Done").click();
  await expect(row(ann, "Dave")).toHaveCount(0);
  await ann.getByRole("link", { name: "Back" }).click();
  await expect(row(ann, "Dave")).toContainText("dave@example.com");

  // Suggested: a yes asks who they are, and someone new is the first answer.
  await call(bob, "people.suggest", { crewId, name: "Michael", email: "mike@example.com" });
  const card = ann.getByRole("group", { name: "Michael" });
  await card.getByRole("button", { name: MEMBERS_WORD.invite }).click({ timeout: 15_000 });
  await expect(sheet(ann).getByRole("radio", { name: MEMBERS_WORD.someoneNew })).toBeChecked();
  await sheet(ann).getByRole("radio", { name: /^Mike/ }).click();
  await shot(ann, "answer-past");
  await sheet(ann).getByRole("button", { name: MEMBERS_WORD.invite, exact: true }).click();
  await expect(card).toHaveCount(0);
  expect((await now(mike)).state).toBe("pending");
  await expect(ann.getByRole("link", { name: /^Past members/ }), "nobody is left there").toHaveCount(0);

  // A member has no page of them.
  await bob.goto(`/crews/${crewId}/members/past`);
  await expect(bob).toHaveURL(`/crews/${crewId}/members`);
});

test("someone whose email is in the crew already can only be dismissed", async () => {
  const { ann, bob, crewId } = phones;
  await call(bob, "people.suggest", { crewId, name: "Pat", email: "pat@example.com" });
  await call(ann, "people.add", { crewId, name: "Patricia", email: "pat@example.com" });
  await open(ann, crewId);
  const card = ann.getByRole("group", { name: "Pat", exact: true });
  await card.getByRole("button", { name: MEMBERS_WORD.invite }).click();
  await expect(card).toContainText(CREW_REFUSAL_WORD.email_in_crew);
  await expect(card.getByRole("button")).toHaveText([MEMBERS_WORD.dismiss]);
  await shot(ann, "only-dismiss");
  await card.getByRole("button", { name: MEMBERS_WORD.dismiss }).click();
  await expect(card).toHaveCount(0);
});

test("Cancel and a long main button fit on the narrowest phone", async () => {
  const { ann, crewId } = phones;
  await ann.setViewportSize({ width: 320, height: 640 });
  await ann.goto(`/crews/${crewId}`);
  await button(ann, "+ Keep score").click();
  await ann.getByRole("button", { name: /^Score sheet/ }).click();
  const layer = ann.getByRole("dialog");
  await expect(layer.getByText(PLAYERS_WORD.who).first()).toBeVisible();
  const main = button(ann, /^(Start|Pick)/);
  const fits = async (file: string) => {
    expect(await main.evaluate((b) => b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight), await main.innerText()).toBe(true);
    expect((await main.boundingBox())!.height).toBe(52);
    await shot(ann, file);
  };
  await fits("narrow-1");
  // The longest there is.
  await main.evaluate((b, words) => (b.textContent = words), startWords(1, 3));
  await fits("narrow-2");
  await main.evaluate((b, words) => (b.textContent = words), startWords(1, 2));
  await fits("narrow-3");
});
