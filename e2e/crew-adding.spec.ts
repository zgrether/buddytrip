import { expect, test, type Page } from "@playwright/test";
import { CREW_REFUSAL_WORD, emailCheckWords, MEMBERS_WORD, PLAYERS_WORD, startWords } from "../src/lib/vocabulary";
import { call, database, invited, putAway, twoPhones, type TwoPhones } from "./twoPhones";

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
  const id = await invited(crewId, name, `was-${name.toLowerCase().replaceAll(" ", "")}@example.com`);
  const at = `${year}-06-01T12:00:00Z`;
  for (let i = 0; i < games; i++) {
    const { data: game } = await database.from("games").insert({ crew_id: crewId, game_type_id: "gtt_generic_card", sheet: "blank_sheet", status: "complete", started_at: at, finished_at: at }).select("id").single().throwOnError();
    await database.from("game_players").insert({ game_id: game.id, seat: 0, person_id: id }).throwOnError();
  }
  await call(ann, "people.remove", { personId: id });
  return id;
}
const fill = async (page: Page, name: string, email: string) => {
  await sheet(page).getByLabel(MEMBERS_WORD.name).fill(name);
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
  await expect(sheet(ann).getByText(emailCheckWords({ has: "none", sends: false }))).toBeVisible();
  await shot(ann, "add-typed");
  await add.click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.added({ name: "Jo", sent: false }))).toBeVisible();
  await expect(sheet(ann).getByLabel(MEMBERS_WORD.name), "ready for the next one").toHaveValue("");
  await shot(ann, "add-added");
  await button(ann, MEMBERS_WORD.copyTheirs).click();
  await expect(button(ann, MEMBERS_WORD.copied)).toBeVisible();
  await shot(ann, "add-copied");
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

test("the crew link is shared, copied and reset from Members", async () => {
  const { ann, bob, crewId } = phones;
  // The phone's own menu, which a headless browser hasn't got.
  await ann.addInitScript(() => {
    const w = window as unknown as { shared: unknown[]; refuse?: string };
    w.shared = [];
    navigator.share = async (data) => {
      if (w.refuse) throw new DOMException("no", w.refuse);
      w.shared.push(data);
    };
  });
  await open(bob, crewId);
  await expect(button(bob, `+ ${MEMBERS_WORD.suggest}`)).toBeVisible();
  await expect(button(bob, MEMBERS_WORD.shareLink), "only an admin has it").toHaveCount(0);

  await ann.route(/crewInvites\.crewLink/, (route) => route.abort());
  await open(ann, crewId);
  const openIt = button(ann, MEMBERS_WORD.shareLink);
  await openIt.click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.noLink)).toBeVisible();
  const share = sheet(ann).getByRole("button", { name: MEMBERS_WORD.shareLink, exact: true });
  const copy = sheet(ann).getByRole("button", { name: MEMBERS_WORD.copyLink, exact: true });
  await ann.unroute(/crewInvites\.crewLink/);
  await share.click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.noLink), "it has the link now").toHaveCount(0);
  await expect(share).toBeEnabled();
  await shot(ann, "share");
  const refuse = (name?: string) => ann.evaluate((n) => void ((window as unknown as { refuse?: string }).refuse = n), name);
  await refuse("AbortError");
  await share.click();
  await expect(sheet(ann).getByRole("alert"), "closing the menu isn't a mistake").toHaveCount(0);
  await refuse("NotAllowedError");
  await share.click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.notShared)).toBeVisible();
  await refuse();
  await share.click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.notShared)).toHaveCount(0);
  const [{ url }] = await ann.evaluate(() => (window as unknown as { shared: { url: string }[] }).shared);
  await copy.click();
  await expect(button(ann, MEMBERS_WORD.copied)).toBeVisible();
  const first = await copied(ann);
  expect(url.split("token=")[1], "both are the one link").toBe(first);

  await button(ann, MEMBERS_WORD.resetLink).click();
  await expect(share, "the question is under the buttons").toBeVisible();
  await shot(ann, "share-reset");
  await button(ann, MEMBERS_WORD.reset).click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.resetDone)).toBeVisible();
  await shot(ann, "share-reset-done");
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
  await shot(ann, "share-shown");
  await ann.mouse.click(195, 60);
  await expect(sheet(ann), "nothing is typed in it, so a tap outside closes it").toHaveCount(0);

  // A browser with no share menu: copying is the main button.
  await ann.addInitScript(() => void (navigator.share = undefined as never));
  await ann.reload();
  await openIt.click();
  await expect(copy).toBeVisible();
  await expect(share).toHaveCount(0);
  await shot(ann, "share-none");
});

test("each sheet that holds typing has a Cancel, which saves nothing", async () => {
  const { ann, bob, crewId } = phones;
  await was(phones, "Dave", 1);
  await call(bob, "people.suggest", { crewId, name: "Sam", email: "sam@example.com" });
  const everyone = async () => (await database.from("people").select("id, name, state").eq("crew_id", crewId).order("id").throwOnError()).data;
  const before = await everyone();
  const cancels = async (page: Page, file: string) => {
    await page.mouse.click(195, 30);
    await expect(sheet(page), "a tap outside does nothing").toBeVisible();
    await shot(page, file);
    await button(page, "Cancel").click();
    await expect(sheet(page)).toHaveCount(0);
  };
  await open(ann, crewId);
  await button(ann, `+ ${MEMBERS_WORD.addSomeone}`).click();
  await fill(ann, "Jo", "jo@example.com");
  await cancels(ann, "cancel-add");

  // Nothing is typed in this one, but it has the same two buttons.
  await ann.getByRole("group", { name: "Sam" }).getByRole("button", { name: MEMBERS_WORD.invite }).click();
  await button(ann, "Cancel").click();
  await expect(sheet(ann)).toHaveCount(0);

  await ann.getByRole("link", { name: MEMBERS_WORD.pastLink(1) }).click();
  await row(ann, "Dave").getByRole("button").click();
  await sheet(ann).getByLabel(MEMBERS_WORD.email).fill("dave@example.com");
  await cancels(ann, "cancel-back");

  await open(bob, crewId);
  await button(bob, `+ ${MEMBERS_WORD.suggest}`).click();
  await fill(bob, "Jo", "jo@example.com");
  await cancels(bob, "cancel-suggest");
  expect(await everyone()).toEqual(before);
});

test("whoever was just added is a line under the email, which goes when the next one is typed", async () => {
  const { ann, crewId } = phones;
  await open(ann, crewId);
  await button(ann, `+ ${MEMBERS_WORD.addSomeone}`).click();
  const [name, email] = [sheet(ann).getByLabel(MEMBERS_WORD.name), sheet(ann).getByLabel(MEMBERS_WORD.email)];
  const places = async () => Promise.all([name, email, button(ann, MEMBERS_WORD.add)].map(async (at) => (await at.boundingBox())!.y));
  // The sheet slides in.
  await expect(async () => expect(await places()).toEqual(await ann.waitForTimeout(200).then(places))).toPass();
  const still = await places();
  const line = sheet(ann).getByRole("status").filter({ hasText: MEMBERS_WORD.added({ name: "Georgina Craig", sent: false }) });
  await fill(ann, "Georgina Craig", "georgina@example.com");
  await button(ann, MEMBERS_WORD.add).click();
  await expect(line).toBeVisible();
  expect(await places(), "just added").toEqual(still);
  const copy = button(ann, MEMBERS_WORD.copyTheirs);
  expect((await copy.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await shot(ann, "line-added");
  await name.fill("S");
  await expect(line).toBeHidden();
  await expect(copy).toBeHidden();
  await fill(ann, "Sam", "sam@example.com");
  await expect(sheet(ann).getByText(emailCheckWords({ has: "none", sends: false }))).toBeVisible();
  expect(await places(), "typing the next one").toEqual(still);
  await shot(ann, "line-typing");
  // A phone that won't copy shows the link, as anywhere else.
  await button(ann, MEMBERS_WORD.add).click();
  await ann.evaluate(() => {
    const no = () => Promise.reject(new DOMException("no", "NotAllowedError"));
    Object.defineProperty(navigator, "clipboard", { value: { write: no, writeText: no } });
  });
  await copy.click();
  await expect(sheet(ann).getByRole("textbox", { name: MEMBERS_WORD.copyTheirs })).toHaveValue(/token=/);
  await shot(ann, "line-shown");
});

test("the line for who was added, the done card and the two buttons fit on the narrowest phone, with a long name", async () => {
  const { ann, crewId } = phones;
  await ann.setViewportSize({ width: 320, height: 640 });
  await open(ann, crewId);
  const pair = [button(ann, `+ ${MEMBERS_WORD.addSomeone}`), button(ann, MEMBERS_WORD.shareLink)];
  for (const b of pair) expect(await b.evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight), await b.innerText()).toBe(true);
  const [add, share] = [(await pair[0].boundingBox())!, (await pair[1].boundingBox())!];
  expect([add.height, share.height, share.y - add.y], "side by side, on one line each").toEqual([52, 52, 0]);
  await shot(ann, "narrow-members");
  await pair[0].click();
  const long = "Bartholomew-Maximilian Featherstonehaugh";
  await fill(ann, long, "long@example.com");
  await button(ann, MEMBERS_WORD.add).click();
  const line = sheet(ann).getByRole("status").filter({ hasText: MEMBERS_WORD.added({ name: long, sent: false }) });
  await expect(line).toBeVisible();
  const [says, link] = [(await line.boundingBox())!, (await button(ann, MEMBERS_WORD.copyTheirs).boundingBox())!];
  expect(link.x, "it wraps beside the link").toBeGreaterThanOrEqual(says.x + says.width);
  expect(await sheet(ann).evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await shot(ann, "narrow-done");
  await expect(button(ann, "Cancel"), "nothing to drop").toHaveCount(0);
  await expect(button(ann, "Done")).toBeVisible();
  await sheet(ann).getByLabel(MEMBERS_WORD.name).fill("K");
  await expect(button(ann, "Cancel")).toBeVisible();
  // A second of the same name.
  await fill(ann, long, "long2@example.com");
  await button(ann, MEMBERS_WORD.add).click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.added({ name: long, sameName: true, sent: false }))).toBeVisible();
  await shot(ann, "narrow-same");
  // However many lines it took, nothing moves when it goes.
  const at = async () => (await sheet(ann).getByLabel(MEMBERS_WORD.email).boundingBox())!.y;
  const before = await at();
  await sheet(ann).getByLabel(MEMBERS_WORD.name).fill("K");
  expect(await at()).toBe(before);
  await sheet(ann).getByLabel(MEMBERS_WORD.name).fill("");
  await button(ann, "Done").click();
  await expect(sheet(ann)).toHaveCount(0);

  await was(phones, long, 1);
  await ann.goto(`/crews/${crewId}/members/past`);
  await row(ann, long).getByRole("button").click();
  await sheet(ann).getByLabel(MEMBERS_WORD.email).fill("back@example.com");
  await button(ann, MEMBERS_WORD.invite).click();
  await expect(sheet(ann).getByRole("status").filter({ hasText: MEMBERS_WORD.backDone(long) })).toBeVisible();
  expect(await sheet(ann).evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await shot(ann, "narrow-back");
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
  await expect(sheet(ann).getByText(MEMBERS_WORD.added({ name: "Dad", sent: false }))).toBeVisible();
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
