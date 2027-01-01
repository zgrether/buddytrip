import { expect, test, type Page } from "@playwright/test";
import { CREWS_WORD, INVITE_PAGE_WORD, MEMBERS_WORD, SHEET_WORD } from "../src/lib/vocabulary";
import { newPerson, removeThem } from "./someoneNew";
import { call, database, PHONE, putAway, traffic, twoPhones, type TwoPhones } from "./twoPhones";

/** Members (CREW_PAGES.md, part 6): Ann runs the crew, Bob is a member. */

let phones: TwoPhones;
let name: string;
test.beforeEach(async ({ browser }) => {
  phones = await twoPhones(browser);
  name = (await call<{ name: string }>(phones.ann, "crews.get", { crewId: phones.crewId }, true)).name;
});
test.afterEach(() => putAway(phones));
removeThem();

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const row = (page: Page, text: string) => page.getByRole("listitem").filter({ has: page.getByText(text, { exact: true }) });
const sheet = (page: Page) => page.getByRole("dialog");
const open = async (page: Page, crewId: string) => {
  await page.goto(`/crews/${crewId}/members`);
  await expect(page.getByRole("heading", { name: /^Members \u00b7/ })).toBeVisible();
};
const shot = async (page: Page, file: string) => void (process.env.SHOTS && (await page.waitForTimeout(300), await page.screenshot({ path: `${process.env.SHOTS}/${file}.png` })));
/** On the dimmed page over the sheet. */
const tapOutside = (page: Page) => page.mouse.click(195, 90);
const stateOf = async (id: string) => (await database.from("people").select("state").eq("id", id).maybeSingle()).data?.state ?? "gone";

test("a member suggests someone, and an admin sees the number, who it is, and says yes", async () => {
  const { ann, bob, crewId } = phones;
  await bob.goto(`/crews/${crewId}/stats`);
  await bob.getByRole("link", { name: CREWS_WORD.openPeople(2) }).click();
  await expect(bob.getByRole("heading", { name: "Members \u00b7 2" })).toBeVisible();
  // Under each name, the one on their account. Everyone sees it, on their own row too.
  await expect(row(bob, "Ann")).toContainText("Test Owner");
  await expect(row(bob, "Bob")).toContainText("Test Planner");
  await shot(bob, "member");
  // Only his own row opens.
  await expect(row(bob, "Ann").getByRole("button")).toHaveCount(0);
  await expect(row(bob, "Bob").getByRole("button")).toHaveCount(1);

  await button(bob, `+ ${MEMBERS_WORD.suggest}`).click();
  const send = button(bob, MEMBERS_WORD.sendTo("Ann"));
  await sheet(bob).getByLabel(MEMBERS_WORD.name).fill("Sam");
  await expect(send, "no email yet").toBeDisabled();
  await sheet(bob).getByLabel(MEMBERS_WORD.email).fill("sam@example.com");
  await shot(bob, "suggest");
  await send.click();
  await expect(bob.getByRole("heading", { name: MEMBERS_WORD.waitingFor("Ann") })).toBeVisible();
  await expect(row(bob, "Sam")).toContainText(MEMBERS_WORD.youSuggested);
  await expect(bob.getByText("sam@example.com"), "only an admin sees it").toHaveCount(0);
  await shot(bob, "member-waiting");

  await ann.goto("/crews");
  await expect(row(ann, name).getByRole("img", { name: CREWS_WORD.waiting(1) })).toHaveText("1");
  await shot(ann, "crews");
  await open(ann, crewId);
  const sam = ann.getByRole("group", { name: "Sam" });
  await expect(sam).toContainText("Bob suggested \u00b7 sam@example.com");
  await shot(ann, "admin");
  await expect(sam.getByRole("button", { name: MEMBERS_WORD.let }), "a yes only invites them").toHaveCount(0);
  await sam.getByRole("button", { name: MEMBERS_WORD.invite, exact: true }).click();
  await expect(row(ann, "Sam")).toContainText(`sam@example.com \u00b7 ${MEMBERS_WORD.pending}`);
  await expect(ann.getByRole("heading", { name: MEMBERS_WORD.waiting })).toHaveCount(0);
  // Bob's phone is told, and not the email.
  await expect(row(bob, "Sam")).toContainText(MEMBERS_WORD.notJoined);
  await expect(bob.getByText("sam@example.com")).toHaveCount(0);
  const { data } = await database.from("person_contacts").select("send_state").eq("crew_id", crewId);
  expect(data, "no invite was asked for").toEqual([{ send_state: null }]);

  await button(bob, "Back").or(bob.getByRole("link", { name: "Back" })).click();
  await expect(bob, "the tab it was opened from").toHaveURL(`/crews/${crewId}/stats`);
});

test("someone who asked with the crew's link is let in, or dismissed, and their email is gone", async ({ browser }) => {
  const { ann, crewId } = phones;
  const { token } = await call<{ token: string }>(ann, "crewInvites.crewLink", { crewId });
  const asks = async (who: string, first?: (email: string) => Promise<unknown>) => {
    const page = await (await browser.newContext({ viewport: PHONE, storageState: undefined })).newPage();
    const email = await newPerson(page, who);
    await first?.(email);
    await page.goto(`/invite?token=${token}`);
    await expect(page.getByText(INVITE_PAGE_WORD.askLine)).toBeVisible();
    await shot(page, "link");
    await button(page, INVITE_PAGE_WORD.ask).click();
    await expect(page.getByRole("heading", { name: INVITE_PAGE_WORD.asked })).toBeVisible();
    await page.context().close();
    return email;
  };
  // Invited already, at the address they sign in with: a yes makes them that person, not a second one.
  const lee = await asks("Lee", (email) => call(ann, "people.add", { crewId, name: "Cousin Lee", email }));
  await open(ann, crewId);
  const card = (who: string) => ann.getByRole("group", { name: who });
  await expect(card("Lee")).toContainText(`${MEMBERS_WORD.asked} \u00b7 ${lee}`);
  await shot(ann, "invited-as");
  await expect(card("Lee")).toContainText(MEMBERS_WORD.invitedAs("Cousin Lee"));
  await card("Lee").getByRole("button", { name: MEMBERS_WORD.let }).click();
  await expect(card("Lee")).toHaveCount(0);
  await expect(ann.getByRole("heading", { name: "Members \u00b7 3" })).toBeVisible();
  await expect(row(ann, "Cousin Lee")).not.toContainText(MEMBERS_WORD.pending);
  await expect(ann.getByText(lee)).toHaveCount(0);
  const kim = await asks("Kim");
  await expect(card("Kim"), "her phone says so by itself").toContainText(kim, { timeout: 15_000 });
  await card("Kim").getByRole("button", { name: MEMBERS_WORD.dismiss }).click();
  await expect(card("Kim")).toHaveCount(0);
  await expect(ann.getByText(kim)).toHaveCount(0);
});

test("an admin changes someone's name and role, and takes people out", async () => {
  const { ann, bob, crewId, people } = phones;
  const { id: dad } = await call<{ id: string }>(ann, "people.add", { crewId, name: "Dad", email: "dad@example.com" });
  await bob.goto(`/crews/${crewId}`);
  await expect(bob.getByRole("tab", { name: "Current" })).toBeVisible();
  await open(ann, crewId);
  await shot(ann, "admin-list");
  await row(ann, "Bob").getByRole("button").click();
  await expect(sheet(ann).getByText("Test Planner"), "the name on his login").toBeVisible();
  await expect(sheet(ann).getByText(MEMBERS_WORD.nameHere, { exact: true })).toBeVisible();
  const [save, remove, all] = [(await button(ann, MEMBERS_WORD.save).boundingBox())!, (await button(ann, MEMBERS_WORD.removeFrom).boundingBox())!, (await sheet(ann).boundingBox())!];
  expect(remove.y, "under Save").toBeGreaterThanOrEqual(save.y + save.height);
  expect(Math.abs(remove.x + remove.width / 2 - all.x - all.width / 2), "centered").toBeLessThan(1);
  await sheet(ann).getByLabel(MEMBERS_WORD.nameHere).fill("Bobby");
  await sheet(ann).getByRole("radio", { name: MEMBERS_WORD.roles.admin }).click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.roleLine.admin)).toBeVisible();
  await shot(ann, "person");
  await button(ann, MEMBERS_WORD.save).click();
  await expect(sheet(ann)).toHaveCount(0);
  await expect(row(ann, "Bobby")).toContainText(MEMBERS_WORD.admin);
  await expect(bob.getByRole("link", { name: "Crew settings" }), "he has the gear now").toBeVisible();

  await row(ann, "Dad").getByRole("button").click();
  await sheet(ann).getByRole("radio", { name: MEMBERS_WORD.roles.admin }).click();
  await expect(sheet(ann)).toContainText(MEMBERS_WORD.roleLine.adminLater);
  await shot(ann, "person-invited");
  await button(ann, MEMBERS_WORD.removeFrom).click();
  await expect(sheet(ann)).toContainText(MEMBERS_WORD.removeInvitedLine);
  await shot(ann, "remove-invited");
  await button(ann, MEMBERS_WORD.remove).click();
  await expect(row(ann, "Dad")).toHaveCount(0);
  expect(await stateOf(dad)).toBe("gone");

  await row(ann, "Bobby").getByRole("button").click();
  await button(ann, MEMBERS_WORD.removeFrom).click();
  await expect(sheet(ann).getByRole("group", { name: `Remove Bobby from ${name}?` })).toContainText(`Bobby\u2019s history will no longer include games from ${name}.`);
  await expect(button(ann, MEMBERS_WORD.removeFrom), "it's been asked").toHaveCount(0);
  await shot(ann, "remove");
  await button(ann, MEMBERS_WORD.remove).click();
  await expect(bob.getByRole("heading", { name: CREWS_WORD.gone })).toBeVisible();
  expect(await stateOf(people.bob)).toBe("former");
  // Nobody else has joined: there is no Leave.
  await expect(ann.getByRole("heading", { name: "Members \u00b7 1" })).toBeVisible();
  await expect(button(ann, MEMBERS_WORD.leave(name))).toHaveCount(0);
  await row(ann, "Ann").getByRole("button").click();
  await expect(sheet(ann).getByLabel(MEMBERS_WORD.myNameHere)).toHaveValue("Ann");
});

test("a member sees which row is theirs, changes their name in this crew only, and leaves", async () => {
  const { ann, bob, crewId, people } = phones;
  await open(bob, crewId);
  const you = (page: Page) => page.getByText(MEMBERS_WORD.you, { exact: true });
  await expect(you(bob)).toHaveCount(1);
  await expect(row(bob, "Bob")).toContainText(MEMBERS_WORD.you);
  await expect(row(bob, "Bob").getByRole("button")).toHaveCSS("background-color", "rgb(219, 248, 244)");
  await expect(row(bob, "Ann").locator("div").first()).not.toHaveCSS("background-color", "rgb(219, 248, 244)");
  // A long name is cut short, and "(you)" isn't.
  const long = "Bartholomew Montgomery-Featherstonehaugh";
  await call(ann, "people.rename", { personId: people.bob, name: long });
  await call(ann, "people.setRole", { personId: people.bob, role: "admin" });
  await expect(row(bob, long)).toContainText(MEMBERS_WORD.admin, { timeout: 15_000 });
  const cut = (what: ReturnType<typeof you>) => what.evaluate((e) => e.scrollWidth > e.clientWidth && getComputedStyle(e).textOverflow === "ellipsis");
  expect([await cut(bob.getByText(long, { exact: true })), (await you(bob).boundingBox())!.width > 25]).toEqual([true, true]);
  await shot(bob, "long");
  await call(ann, "people.setRole", { personId: people.bob, role: "member" });
  await call(ann, "people.rename", { personId: people.bob, name: "Bob" });
  await open(bob, crewId);

  await row(bob, "Bob").getByRole("button").click();
  await expect(sheet(bob).getByRole("button", { name: MEMBERS_WORD.leave(name) }), "only at the foot of the page").toHaveCount(0);
  await expect(sheet(bob).getByText("Test Planner")).toBeVisible();
  await shot(bob, "mine");
  await sheet(bob).getByLabel(MEMBERS_WORD.myNameHere).fill("test planner");
  await button(bob, MEMBERS_WORD.save).click();
  await expect(row(bob, "test planner")).toBeVisible();
  await expect(row(bob, "test planner").getByText("Test Planner", { exact: true }), "the same name isn't said twice").toHaveCount(0);
  await row(bob, "test planner").getByRole("button").click();
  await sheet(bob).getByLabel(MEMBERS_WORD.myNameHere).fill("Robert");
  await button(bob, MEMBERS_WORD.save).click();
  await expect(row(bob, "Robert")).toBeVisible();
  expect((await database.from("people").select("name, account:accounts(display_name)").eq("id", people.bob).single()).data).toEqual({ name: "Robert", account: { display_name: "Test Planner" } });

  await button(bob, MEMBERS_WORD.leave(name)).click();
  await expect(bob.getByText(`Your history will no longer include games from ${name}.`)).toBeVisible();
  await shot(bob, "mine-leave");
  await button(bob, MEMBERS_WORD.leaveDo).click();
  await expect(bob).toHaveURL("/crews");
  await expect(row(bob, name)).toHaveCount(0);
  expect(await stateOf(people.bob)).toBe("former");
  await open(ann, crewId);
  await expect(row(ann, "Robert")).toHaveCount(0);
});

test("the only admin chooses another, and then leaves", async () => {
  const { ann, bob, crewId, people } = phones;
  await call(ann, "people.add", { crewId, name: "Dad", email: "dad@example.com" });
  await open(ann, crewId);
  await button(ann, MEMBERS_WORD.leave(name)).click();
  await expect(ann.getByText(MEMBERS_WORD.onlyAdmin)).toBeVisible();
  await expect(button(ann, MEMBERS_WORD.leaveDo)).toHaveCount(0);
  await shot(ann, "admin-leave");
  await button(ann, MEMBERS_WORD.choose).click();
  await expect(sheet(ann).getByRole("radio"), "Dad hasn't joined").toHaveCount(1);
  await shot(ann, "choose");
  await button(ann, MEMBERS_WORD.make("Bob")).click();
  await expect(ann.getByText(MEMBERS_WORD.leaveLine(name))).toBeVisible();
  await shot(ann, "leave");
  await button(ann, MEMBERS_WORD.leaveDo).click();
  await expect(ann).toHaveURL("/crews");
  await expect(row(ann, name)).toHaveCount(0);
  await open(bob, crewId);
  await expect(row(bob, "Bob")).toContainText(MEMBERS_WORD.admin);
  expect(await stateOf(people.ann)).toBe("former");
});

test("an archived crew has the list and Leave, and nothing to change", async () => {
  const { ann, bob, crewId } = phones;
  await call(bob, "people.suggest", { crewId, name: "Sam", email: "sam@example.com" });
  await call(ann, "crews.archive", { crewId });
  await open(ann, crewId);
  await expect(ann.getByRole("listitem").getByRole("button")).toHaveCount(0);
  await expect(ann.getByText("Sam")).toHaveCount(0);
  await open(bob, crewId);
  await expect(button(bob, `+ ${MEMBERS_WORD.suggest}`)).toHaveCount(0);
  await expect(row(bob, "Bob")).toContainText(MEMBERS_WORD.you);
  await shot(bob, "archived");
  await button(bob, MEMBERS_WORD.leave(name)).click();
  await button(bob, MEMBERS_WORD.leaveDo).click();
  await expect(bob).toHaveURL("/crews");
});

test("an open page asks for nothing, and many changes at once are few reads", async () => {
  test.setTimeout(90_000);
  const { ann, bob, crewId, people } = phones;
  await open(bob, crewId);
  await bob.waitForTimeout(7000);
  const asked = traffic(bob);
  await bob.waitForTimeout(4000);
  expect(asked, "nothing changed").toEqual([]);
  // Twenty over ten seconds.
  for (let i = 0; i < 20; i++) {
    await call(ann, "people.rename", { personId: people.bob, name: `Bob ${i + 1}` });
    await ann.waitForTimeout(400);
  }
  await expect(row(bob, "Bob 20"), "the last one isn't lost").toBeVisible({ timeout: 15_000 });
  const reads = asked.filter((p) => p === "people.members").length;
  expect(reads).toBeGreaterThan(0);
  expect(reads, "one every five seconds").toBeLessThanOrEqual(4);
});

test("the arrow and the dot are where they are on the crew's page, on a phone", async () => {
  const { ann, crewId } = phones;
  const boxes = async (path: string) => {
    await ann.goto(`/crews/${crewId}${path}`);
    const header = ann.getByRole("banner");
    await expect(header.getByRole("heading")).toBeVisible();
    const box = (what: string) => header.locator(what).first().boundingBox();
    return { arrow: await box("a[aria-label=Back]"), dot: await box("span.rounded-full") };
  };
  expect(await boxes("/members")).toEqual(await boxes(""));
});

test("a yes that can't be done says why, and two people with one name are told apart", async () => {
  const { ann, bob, crewId } = phones;
  await call(ann, "people.add", { crewId, name: "Sam", email: "sam@example.com" });
  await call(bob, "people.suggest", { crewId, name: "Sam", email: "sam@example.com" });
  await open(ann, crewId);
  const card = ann.getByRole("group", { name: "Sam" });
  await button(ann, MEMBERS_WORD.invite).click();
  await expect(card.getByRole("alert")).toContainText("already has that email");
  await shot(ann, "refused");
  await button(ann, MEMBERS_WORD.dismiss).click();
  await expect(card).toHaveCount(0);
  await call(ann, "people.add", { crewId, name: "Bob", email: "bob2@example.com" });
  await open(bob, crewId);
  await expect(row(bob, "Bob")).toHaveCount(2);
  await shot(bob, "same-name");
});

test("a big crew comes fifty at a time, and a list that can't be read says so", async () => {
  const { ann, bob, crewId } = phones;
  // Suggested, and let in by the database: an admin's yes or add counts against the sixty email checks an hour that every test shares.
  const suggest = (i: number) => call(bob, "people.suggest", { crewId, name: `Person ${String(i).padStart(2, "0")}`, email: `big${i}@example.com` });
  for (let i = 0; i < 55; i += 11) await Promise.all(Array.from({ length: 11 }, (_, j) => suggest(i + j)));
  await database.from("person_contacts").update({ is_suggestion: false }).eq("crew_id", crewId).throwOnError();
  await database.from("people").update({ state: "pending" }).eq("crew_id", crewId).eq("state", "suggested").throwOnError();
  await open(bob, crewId);
  await expect(bob.getByRole("heading", { name: "Members \u00b7 57" })).toBeVisible();
  await expect(bob.getByRole("listitem")).toHaveCount(50);
  await button(bob, CREWS_WORD.more).scrollIntoViewIfNeeded();
  await shot(bob, "big");
  await button(bob, CREWS_WORD.more).click();
  await expect(bob.getByRole("listitem")).toHaveCount(57);

  await ann.route(/people\.members/, (route) => route.abort());
  await ann.goto(`/crews/${crewId}/members`);
  await expect(button(ann, SHEET_WORD.tryAgain)).toBeVisible({ timeout: 20_000 });
  await shot(ann, "failed");
  await ann.unroute(/people\.members/);
  await button(ann, SHEET_WORD.tryAgain).click();
  await expect(ann.getByRole("heading", { name: "Members \u00b7 57" })).toBeVisible();
});

test("an admin has the number beside the people icon, which changes by itself and is no request of its own", async () => {
  const { ann, bob, crewId } = phones;
  const suggest = (who: string) => call<{ id: string }>(bob, "people.suggest", { crewId, name: who, email: `${who.toLowerCase()}@example.com` });
  const link = (page: Page, waiting: number) => page.getByRole("link", { name: CREWS_WORD.openPeople(2, waiting), exact: true });
  const asked = traffic(ann);
  await ann.goto(`/crews/${crewId}`);
  await expect(link(ann, 0)).toBeVisible();
  await ann.waitForTimeout(1500);
  expect(asked.filter((p) => p.startsWith("people.")), "the page opens with no read of who waits").toEqual([]);
  await bob.goto(`/crews/${crewId}`);
  await expect(link(bob, 0)).toBeVisible();

  const { id: sam } = await suggest("Sam");
  await expect(link(ann, 1)).toHaveText(/1$/, { timeout: 15_000 });
  await suggest("Lee");
  await expect(link(ann, 2)).toHaveText(/2$/, { timeout: 15_000 });
  await shot(ann, "header");
  await expect(link(bob, 0), "a member has no number").toBeVisible();
  // Another phone of an admin's answers one.
  await call(ann, "people.review", { personId: sam, approve: false });
  await expect(link(ann, 1)).toBeVisible({ timeout: 15_000 });

  await call(ann, "crews.archive", { crewId });
  await expect(link(ann, 0), "an archived crew has none").toBeVisible({ timeout: 15_000 });
});

test("the number has room beside six faces on a narrow phone", async () => {
  const { ann, bob, crewId } = phones;
  for (const who of ["Cat", "Dan", "Eve", "Fay"]) await call(ann, "people.add", { crewId, name: who, email: `${who.toLowerCase()}@example.com` });
  for (let i = 0; i < 10; i++) await call(bob, "people.suggest", { crewId, name: `Sam ${i}`, email: `sam${i}@example.com` });
  await ann.goto(`/crews/${crewId}`);
  const link = ann.getByRole("link", { name: CREWS_WORD.openPeople(6, 10) });
  for (const width of [320, 360, 375]) {
    await ann.setViewportSize({ width, height: 700 });
    const [number, gear] = [(await link.getByText("10", { exact: true }).boundingBox())!, (await ann.getByRole("link", { name: "Crew settings" }).boundingBox())!];
    expect(number.x + number.width, `${width} wide`).toBeLessThanOrEqual(gear.x);
    await shot(ann, `header-${width}`);
  }
});

test("Save is off until something differs, and a changed sheet isn't lost to a stray tap", async () => {
  const { ann, bob, crewId, people } = phones;
  const person = async () => (await database.from("people").select("name, role").eq("id", people.bob).single()).data;
  const [save, cancel, field] = [button(ann, MEMBERS_WORD.save), button(ann, "Cancel"), sheet(ann).getByLabel(MEMBERS_WORD.nameHere)];
  const role = (r: "admin" | "member") => sheet(ann).getByRole("radio", { name: MEMBERS_WORD.roles[r] }).click();
  const openBob = () => row(ann, "Bob").getByRole("button").click();
  await open(ann, crewId);
  await openBob();
  await expect(save).toBeDisabled();
  await shot(ann, "save-off");
  const [c, s] = [(await cancel.boundingBox())!, (await save.boundingBox())!];
  expect([c.height, s.height, Math.round(s.x - c.x - c.width), s.width > 2 * c.width]).toEqual([52, 52, 10, true]);
  await tapOutside(ann);
  await expect(sheet(ann), "nothing to lose").toHaveCount(0);

  await openBob();
  await role("admin");
  await expect(save).toBeEnabled();
  await shot(ann, "save-on");
  await tapOutside(ann);
  await expect(sheet(ann).getByRole("radio", { name: MEMBERS_WORD.roles.admin })).toBeChecked();
  await role("member");
  await expect(save, "put back").toBeDisabled();
  await field.fill("  Bob ");
  await expect(save, "only spaces around it").toBeDisabled();
  await field.fill("");
  await expect(save, "no name").toBeDisabled();
  await field.fill("Bobby");
  await expect(save).toBeEnabled();

  // Asked, its card is the only one with a Cancel, and that keeps what was typed.
  await button(ann, MEMBERS_WORD.removeFrom).click();
  await expect(save).toHaveCount(0);
  await expect(cancel).toHaveCount(1);
  await cancel.click();
  await expect(field).toHaveValue("Bobby");

  // Three ways to drop it.
  for (const leave of [() => cancel.click(), () => ann.keyboard.press("Escape"), () => ann.goBack()]) {
    await leave();
    await expect(sheet(ann)).toHaveCount(0);
    await expect(ann).toHaveURL(`/crews/${crewId}/members`);
    await openBob();
    await expect(field).toHaveValue("Bob");
    await expect(save).toBeDisabled();
    await field.fill("Bobby");
  }
  expect(await person(), "nothing was saved").toEqual({ name: "Bob", role: "member" });

  // What Bob changes meanwhile isn't a change of Ann's.
  await field.fill("Bob");
  await role("admin");
  await call(bob, "people.rename", { personId: people.bob, name: "Robert" });
  await expect(field).toHaveValue("Robert", { timeout: 15_000 });
  await save.click();
  await expect(sheet(ann)).toHaveCount(0);
  expect(await person()).toEqual({ name: "Robert", role: "admin" });

  // My own sheet, the same.
  await row(ann, "Ann").getByRole("button").click();
  await expect(save).toBeDisabled();
  await sheet(ann).getByLabel(MEMBERS_WORD.myNameHere).fill("Anna");
  await tapOutside(ann);
  await shot(ann, "mine-changed");
  await cancel.click();
  await expect(sheet(ann)).toHaveCount(0);
  await expect(row(ann, "Ann")).toBeVisible();
});

test("a name that was saved and a role that wasn't: it says so, and Save does the rest", async () => {
  const { ann, crewId, people } = phones;
  await open(ann, crewId);
  await row(ann, "Bob").getByRole("button").click();
  await sheet(ann).getByLabel(MEMBERS_WORD.nameHere).fill("Bobby");
  await sheet(ann).getByRole("radio", { name: MEMBERS_WORD.roles.admin }).click();
  const asked = traffic(ann);
  await ann.route(/people\.setRole/, (route) => route.abort());
  await button(ann, MEMBERS_WORD.save).click();
  await expect(sheet(ann).getByRole("alert")).toHaveText(MEMBERS_WORD.partSaved(["name"], ["role"]));
  await expect(sheet(ann).getByLabel(MEMBERS_WORD.nameHere)).toHaveValue("Bobby");
  await shot(ann, "only-name");
  await ann.unroute(/people\.setRole/);
  await button(ann, MEMBERS_WORD.save).click();
  await expect(sheet(ann)).toHaveCount(0);
  expect(asked.filter((p) => p === "people.rename"), "the name once").toHaveLength(1);
  expect((await database.from("people").select("name, role").eq("id", people.bob).single()).data).toEqual({ name: "Bobby", role: "admin" });
});

test("a suggestion that has been started isn't lost to a stray tap", async () => {
  const { bob, crewId } = phones;
  await open(bob, crewId);
  await button(bob, `+ ${MEMBERS_WORD.suggest}`).click();
  await expect(sheet(bob)).toBeVisible();
  await tapOutside(bob);
  await expect(sheet(bob)).toHaveCount(0);
  await button(bob, `+ ${MEMBERS_WORD.suggest}`).click();
  await sheet(bob).getByLabel(MEMBERS_WORD.email).fill("s");
  await tapOutside(bob);
  await expect(sheet(bob).getByLabel(MEMBERS_WORD.email)).toHaveValue("s");
  await bob.keyboard.press("Escape");
  await expect(sheet(bob)).toHaveCount(0);
});
