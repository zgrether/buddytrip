import { expect, test } from "@playwright/test";
import { TEST_EMAIL_KEY } from "../src/__tests__/helpers/emailKey";
import { deleteTestCrew } from "../src/__tests__/helpers/sweepLeakedCrews";
import { addressHash } from "../src/server/lib/addressHash";
import { stopLinks } from "../src/server/lib/stopLink";
import { call, database, PHONE } from "./twoPhones";

/** Unsubscribe, from the email's link, by someone who has no account (p3-Stop). */
test("stops from the email's link, and allows invites again", async ({ page, browser }) => {
  process.env.EMAIL_HASH_KEY = TEST_EMAIL_KEY;
  const email = `stop-${crypto.randomUUID().slice(0, 8)}@example.com`;
  const { page: link } = stopLinks(addressHash(email));
  const at = new URL(link);
  await page.goto("/");
  const { id: crewId } = await call<{ id: string }>(page, "crews.create", { name: "Stop emails" });
  const { id } = await call<{ id: string }>(page, "people.add", { crewId, name: "Dad", email });
  // As the email being sent leaves it.
  expect((await database.from("person_contacts").update({ address_hash: addressHash(email) }).eq("person_id", id)).error).toBeNull();
  const waiting = async () => (await call<{ people: unknown[] }>(page, "people.list", { crewId, state: "pending" }, true)).people.length;

  const stranger = await (await browser.newContext({ viewport: PHONE, storageState: { cookies: [], origins: [] } })).newPage();
  await stranger.goto(at.pathname + at.search);
  await expect(stranger).toHaveTitle("Unsubscribe from crew invites?");
  await expect(stranger.getByRole("heading", { name: "Unsubscribe from crew invites?" })).toBeVisible();
  expect(await waiting(), "opening it changed nothing").toBe(1);

  await stranger.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(stranger.getByRole("heading", { name: "You\u2019re unsubscribed" })).toBeVisible();
  expect(await waiting()).toBe(0);
  await stranger.reload();
  await stranger.getByRole("button", { name: "Allow invites again" }).click();
  await expect(stranger.getByRole("heading", { name: "You can be invited again" })).toBeVisible();
  await stranger.reload();
  await expect(stranger.getByRole("button", { name: "Unsubscribe" })).toBeVisible();

  const posted = await stranger.request.post(`/stop/mail${at.search}`, { form: { "List-Unsubscribe": "One-Click" }, maxRedirects: 0 });
  expect([posted.status(), await posted.text()]).toEqual([200, ""]);
  await stranger.reload();
  await expect(stranger.getByRole("heading", { name: "You\u2019re unsubscribed" })).toBeVisible();
  await stranger.context().close();
  await deleteTestCrew(database, crewId);
});
