import { expect, test, type Page } from "@playwright/test";
import { CREW_REFUSAL_WORD, emailCheckWords, INVITE_SEND_WORD, MEMBERS_WORD, NEW_CREW_WORD, TRIED_TODAY_WORD } from "../src/lib/vocabulary";
import { asIfItSends, call, database, invited, putAway, twoPhones, type TwoPhones } from "./twoPhones";

/**
 * What an admin reads and taps when saving someone emails them (CREW_PAGES.md, part 6). Nothing can be sent from here, so
 * the live app's answers are made up. Who is really emailed is tested in `inviteEmails.api.test.ts`.
 */

let phones: TwoPhones;
test.beforeEach(async ({ browser }) => {
  phones = await twoPhones(browser);
});
test.afterEach(() => putAway(phones));

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const row = (page: Page, text: string) => page.getByRole("listitem").filter({ has: page.getByText(text, { exact: true }) });
const sheet = (page: Page) => page.getByRole("dialog");
const shot = async (page: Page, file: string) => void (process.env.SHOTS && (await page.waitForTimeout(300), await page.screenshot({ path: `${process.env.SHOTS}/${file}.png` })));
const open = async (page: Page, crewId: string) => {
  await page.goto(`/crews/${crewId}/members`);
  await expect(page.getByRole("heading", { name: /^Members \u00b7/ })).toBeVisible();
};
const sent = (personId: string, daysAgo: number) =>
  database.from("people").update({ invited_at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(), invite_count: 1 }).eq("id", personId).throwOnError();
/** The live app's answer to Send: these results, in the order asked. */
const answers = async (page: Page, ...results: string[]) => {
  const asked: { personIds: string[]; note: string | null }[] = [];
  await page.route(/crewInvites\.send\b/, async (route) => {
    const body = route.request().postDataJSON();
    const input = (body["0"] ?? body).json;
    asked.push(input);
    const json = { result: { data: { json: input.personIds.map((personId: string, i: number) => ({ personId, result: results[i] })) } } };
    await route.fulfill({ json: body["0"] ? [json] : json });
  });
  return asked;
};

test("adding someone says what is sent before, and what happened after", async () => {
  const { ann, crewId } = phones;
  await asIfItSends(ann);
  await open(ann, crewId);
  await button(ann, `+ ${MEMBERS_WORD.addSomeone}`).click();
  await sheet(ann).getByLabel(MEMBERS_WORD.name).fill("Georgina Craig");
  await sheet(ann).getByLabel(MEMBERS_WORD.email).fill("georgina@example.com");
  await expect(sheet(ann).getByText(emailCheckWords({ has: "none", sends: true }))).toBeVisible();
  await shot(ann, "send-typed");
  await button(ann, MEMBERS_WORD.add).click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.added({ name: "Georgina Craig", sent: true }))).toBeVisible();
  await expect(button(ann, MEMBERS_WORD.copyTheirs)).toBeVisible();
  await shot(ann, "send-added");
});

test("an invited person's email is corrected, and Save says it sends an invite", async () => {
  const { ann, crewId } = phones;
  const lou = await invited(crewId, "Lou", "lou@gmial.com");
  await sent(lou, 3);
  await ann.setViewportSize({ width: 320, height: 760 });
  await open(ann, crewId);
  await row(ann, "Lou").getByRole("button").click();
  const email = sheet(ann).getByLabel(MEMBERS_WORD.email);
  const save = button(ann, MEMBERS_WORD.save);
  await expect(save).toBeDisabled();
  await expect(button(ann, MEMBERS_WORD.sendAgain)).toBeVisible();
  await shot(ann, "email-invited");

  // Where it can't be emailed, it's only saved.
  await email.fill("lou@example.com");
  await expect(save, "until it's known whether it sends").toBeDisabled();
  await expect(sheet(ann).getByText(emailCheckWords({ has: "none", sends: false }))).toBeVisible();
  await expect(save).toBeEnabled();
  await expect(button(ann, MEMBERS_WORD.sendAgain), "it's about the old one").toHaveCount(0);
  await shot(ann, "email-not-sent");
  await email.fill(" Lou@gmial.com");
  await expect(save, "the same one").toBeDisabled();

  await asIfItSends(ann);
  await email.fill("lou2@example.com");
  const saveSend = button(ann, MEMBERS_WORD.saveSend);
  await expect(saveSend).toBeEnabled();
  for (const b of [saveSend, button(ann, "Cancel")]) expect(await b.evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight), await b.innerText()).toBe(true);
  await shot(ann, "email-sends");
  await ann.mouse.click(160, 20);
  await expect(sheet(ann), "a stray tap doesn't lose it").toBeVisible();
  await saveSend.click();
  await expect(sheet(ann)).toHaveCount(0);
  await expect(row(ann, "Lou")).toContainText("lou2@example.com \u00b7 pending invite");

  // Somebody else's: the name is saved, and the email isn't.
  await row(ann, "Lou").getByRole("button").click();
  await sheet(ann).getByLabel(MEMBERS_WORD.nameHere).fill("Louise");
  await email.fill("test-planner@buddytrip.app");
  await saveSend.click();
  await expect(sheet(ann).getByText(CREW_REFUSAL_WORD.email_in_crew)).toBeVisible();
  await expect(sheet(ann).getByRole("alert")).toHaveText(MEMBERS_WORD.partSaved(["name"], ["email"]));
  await shot(ann, "email-refused");
});

test("Send again, for one who wasn't reached, says what came of it", async () => {
  const { ann, crewId } = phones;
  const lou = await invited(crewId, "Lou", "lou@gmial.com");
  await database.from("person_contacts").update({ send_state: "failed" }).eq("person_id", lou).throwOnError();
  await open(ann, crewId);
  await row(ann, "Lou").getByRole("button").click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.notSent)).toBeVisible();
  await shot(ann, "again-failed");
  const asked = await answers(ann, "sent_today");
  await button(ann, MEMBERS_WORD.sendAgain).click();
  await expect(sheet(ann).getByText(TRIED_TODAY_WORD)).toBeVisible();
  await expect(sheet(ann).getByText(INVITE_SEND_WORD.sent_today)).toHaveCount(0);
  expect(asked.map((a) => a.personIds)).toEqual([[lou]]);
  await shot(ann, "again-today");

  // Someone who was emailed today keeps the plain line.
  await sent(await invited(crewId, "Today", "today@example.com"), 0);
  await open(ann, crewId);
  await row(ann, "Today").getByRole("button").click();
  await button(ann, MEMBERS_WORD.sendAgain).click();
  await expect(sheet(ann).getByText(INVITE_SEND_WORD.sent_today)).toBeVisible();
});

test("Send invites and Follow up go to whoever is ticked, and say who was left out", async () => {
  const { ann, bob, crewId } = phones;
  const [kate, ray, dad, jo] = [await invited(crewId, "Kate", "kate@example.com"), await invited(crewId, "Ray", "ray@example.com"), await invited(crewId, "Dad", "dad@example.com"), await invited(crewId, "Jo", "jo@example.com")];
  await sent(dad, 3);
  await sent(jo, 3);
  await sent(await invited(crewId, "Today", "today@example.com"), 0);
  await open(bob, crewId);
  await expect(button(bob, MEMBERS_WORD.sendInvites), "a member has neither").toHaveCount(0);
  await open(ann, crewId);
  await expect(ann.getByText(MEMBERS_WORD.ready(2))).toBeVisible();
  await expect(ann.getByText(MEMBERS_WORD.notYet(2)), "not the one emailed today").toBeVisible();
  await shot(ann, "nudges");

  const asked = await answers(ann, "queued", "held");
  await button(ann, MEMBERS_WORD.sendInvites).click();
  await expect(sheet(ann).getByRole("checkbox")).toHaveCount(2);
  await shot(ann, "send-invites");
  await button(ann, MEMBERS_WORD.sendToMany(2)).click();
  await expect(sheet(ann).getByText(INVITE_SEND_WORD.held)).toBeVisible();
  await expect(sheet(ann).getByRole("status")).toHaveText(`${MEMBERS_WORD.onTheirWay(1)} ${MEMBERS_WORD.notEmailed(1)}`);
  await shot(ann, "send-after");
  await button(ann, "Done").click();

  await button(ann, MEMBERS_WORD.followUp).click();
  await sheet(ann).getByLabel(MEMBERS_WORD.note).fill("We're playing Saturday!");
  await sheet(ann).getByRole("checkbox", { name: /^Jo/ }).click();
  await expect(button(ann, "Cancel")).toBeVisible();
  await ann.mouse.click(195, 30);
  await expect(sheet(ann), "a stray tap doesn't lose the note").toBeVisible();
  await shot(ann, "follow-up");
  await button(ann, MEMBERS_WORD.sendToMany(1)).click();
  await expect(sheet(ann)).toHaveCount(0);
  await expect(ann.getByText(MEMBERS_WORD.onTheirWay(1))).toBeVisible();
  expect(asked).toMatchObject([{ personIds: [kate, ray], note: null }, { personIds: [dad], note: "We're playing Saturday!" }]);
});

test("a yes to a suggestion, and someone invited back, say whether an email is on its way", async () => {
  const { ann, bob, crewId } = phones;
  await call(bob, "people.suggest", { crewId, name: "Sam", email: "sam@example.com" });
  const dave = await invited(crewId, "Dave", "was-dave@example.com");
  // A game keeps him as a past member.
  const { data: game } = await database.from("games").insert({ crew_id: crewId, game_type_id: "gtt_generic_card", sheet: "blank_sheet", status: "complete", started_at: "2025-06-01T12:00:00Z", finished_at: "2025-06-01T12:00:00Z" }).select("id").single().throwOnError();
  await database.from("game_players").insert({ game_id: game.id, seat: 0, person_id: dave }).throwOnError();
  await call(ann, "people.remove", { personId: dave });
  await asIfItSends(ann);
  await ann.goto(`/crews/${crewId}/members/past`);
  await row(ann, "Dave").getByRole("button").click();
  await sheet(ann).getByLabel(MEMBERS_WORD.email).fill("dave@example.com");
  await button(ann, MEMBERS_WORD.invite).click();
  await expect(sheet(ann).getByText(MEMBERS_WORD.next(true))).toBeVisible();
  await shot(ann, "back-sent");
  await open(ann, crewId);
  await ann.getByRole("group", { name: "Sam" }).getByRole("button", { name: MEMBERS_WORD.invite }).click();
  await expect(ann.getByText(MEMBERS_WORD.yesDone("Sam", true))).toBeVisible();
  await shot(ann, "yes-sent");
});

test("New crew says who will be emailed when it's made", async () => {
  const { ann } = phones;
  await asIfItSends(ann);
  await ann.goto("/crews");
  await button(ann, /New crew/).click();
  for (const name of ["Mom", "Sam"]) {
    await button(ann, `+ ${NEW_CREW_WORD.addSomeone}`).click();
    await sheet(ann).last().getByLabel(NEW_CREW_WORD.nameHere).fill(name);
    await sheet(ann).last().getByLabel(NEW_CREW_WORD.email).fill(`${name.toLowerCase()}@example.com`);
    await expect(sheet(ann).last().getByText(emailCheckWords({ has: "none", sends: true }))).toBeVisible();
    await button(ann, NEW_CREW_WORD.save).click();
  }
  await expect(ann.getByText(NEW_CREW_WORD.willEmail(["Mom", "Sam"]))).toBeVisible();
  await shot(ann, "new-crew-line");
});
