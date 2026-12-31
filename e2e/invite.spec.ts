import { expect, test, type Page } from "@playwright/test";
import { deleteTestCrew } from "../src/__tests__/helpers/sweepLeakedCrews";
import { call, database, PHONE, phoneOf } from "./twoPhones";

/** One person's invite, from its link to the crew (CREW_PAGES.md section 5e). */
const crews: string[] = [];
const logins: string[] = [];
test.afterAll(async () => {
  for (const id of crews) await deleteTestCrew(database, id);
  for (const id of logins) await database.auth.admin.deleteUser(id);
});
const newEmail = () => `invite-${crypto.randomUUID().slice(0, 8)}@example.com`;

async function invite(page: Page, email: string) {
  await page.goto("/");
  const { id: crewId } = await call<{ id: string }>(page, "crews.create", { name: "Mom, Dad & me" });
  crews.push(crewId);
  const { id: personId } = await call<{ id: string }>(page, "people.add", { crewId, name: "Dad", email });
  const { token } = await call<{ token: string }>(page, "crewInvites.forPerson", { personId });
  return { crewId, link: `/invite?token=${token}` };
}
const stranger = async (page: Page) => (await page.context().browser()!.newContext({ viewport: PHONE, storageState: { cookies: [], origins: [] } })).newPage();
/** The stack sends no email. The code is a real one, and so is checking it. */
async function typeCode(page: Page, email: string) {
  await page.route("**/auth/v1/otp**", (r) => r.fulfill({ json: {} }));
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText(`We sent a 6-digit code to ${email}.`)).toBeVisible();
  const { data, error } = await database.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  logins.push(data.user.id);
  // Reading the email in another app can load the page again.
  await page.reload();
  const code = data.properties.email_otp;
  await page.getByLabel("6-digit code").pressSequentially(code === "111111" ? "222222" : "111111");
  await expect(page.getByText("That code is wrong or too old.")).toBeVisible();
  await page.getByLabel("6-digit code").pressSequentially(code);
}
const sayName = async (page: Page, name: string) => {
  await page.getByRole("textbox", { name: "What\u2019s your name?" }).fill(name);
  await page.getByRole("button", { name: "Continue" }).click();
};

test("a new person types the code sent to the invited address, and that is the Join", async ({ page }) => {
  const email = newEmail();
  const { crewId, link } = await invite(page, email);
  const dad = await stranger(page);
  await dad.goto(link);
  await expect(dad.getByRole("heading", { name: /invited you$/ })).toBeVisible();
  await expect(dad.getByText("joining Mom, Dad & me")).toBeVisible();
  await typeCode(dad, email);
  await sayName(dad, "Rick");
  await expect(dad).toHaveURL(`/crews/${crewId}`);
  await expect(dad.getByRole("heading", { name: "Mom, Dad & me" })).toBeVisible();
  // The same link again is a way back in.
  await dad.goto(link);
  await expect(dad).toHaveURL(`/crews/${crewId}`);
  const other = await stranger(page);
  await other.goto(link);
  await expect(other.getByRole("heading", { name: "This invite has already been used" })).toBeVisible();
  await expect(other.getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("at another address it asks, and signing out goes back to the invite", async ({ page }) => {
  const { crewId, link } = await invite(page, newEmail());
  const dad = await stranger(page);
  await dad.goto(link);
  await typeCode(dad, newEmail());
  await expect(dad.getByRole("heading", { name: "Are you Dad?" })).toBeVisible();
  await expect(dad.getByText(/^This invite was sent to Dad at i\u2022\u2022\u2022.@example\.com\./)).toBeVisible();
  await expect(dad.getByText("Not Dad? Ask for an invite of your own.", { exact: true })).toBeVisible();
  await dad.getByRole("button", { name: /^Sign in as i\u2022\u2022\u2022.@example\.com$/ }).click();
  await expect(dad.getByRole("heading", { name: /invited you$/ })).toBeVisible();
  await expect(dad).toHaveURL(link);
  await typeCode(dad, newEmail());
  await dad.getByRole("button", { name: "Yes, I\u2019m Dad" }).click();
  await sayName(dad, "Rick");
  await expect(dad).toHaveURL(`/crews/${crewId}`);
});

test("signed in: the invited address joins with a tap, and someone in the crew goes to it", async ({ page, browser }) => {
  const { crewId, link } = await invite(page, "test-planner@buddytrip.app");
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "You\u2019re already in Mom, Dad & me" })).toBeVisible();
  await page.getByRole("link", { name: "Go to Mom, Dad & me" }).click();
  await expect(page).toHaveURL(`/crews/${crewId}`);
  const bob = await phoneOf(browser, "planner");
  await bob.goto(link);
  await expect(bob.getByText("You\u2019ll join as Dad.")).toBeVisible();
  await bob.getByRole("button", { name: "Join", exact: true }).click();
  await expect(bob).toHaveURL(`/crews/${crewId}`);
  await bob.context().close();
});

test("a free sheet on the phone is saved, and they still land in the crew", async ({ page }) => {
  const email = newEmail();
  const { crewId, link } = await invite(page, email);
  const dad = await stranger(page);
  await dad.goto("/");
  await dad.getByRole("button", { name: "Keep score", exact: true }).click();
  await dad.getByRole("button", { name: "Add", exact: true }).click();
  await dad.getByRole("dialog", { name: "Add a name" }).getByRole("textbox").fill("Rick");
  await dad.keyboard.press("Enter");
  await dad.getByRole("button", { name: "Start", exact: true }).click();
  await expect(dad).toHaveURL("/sheet");
  await dad.goto(link);
  await typeCode(dad, email);
  await dad.getByRole("radio", { name: "Rick" }).click();
  await dad.getByRole("button", { name: "Save the game" }).click();
  await expect(dad).toHaveURL(`/crews/${crewId}`);
  await dad.goto("/");
  await expect(dad.getByRole("link", { name: /Rick/ }), "the game is theirs").toHaveCount(1);
});

test("cancelling at Google comes back to the invite, and a link that names nothing says so", async ({ page }) => {
  const { link } = await invite(page, newEmail());
  const dad = await stranger(page);
  await dad.goto(`/auth/callback?error=access_denied&next=${encodeURIComponent(link)}`);
  await expect(dad.getByText("Google didn\u2019t sign you in. Try again, or use your email.")).toBeVisible();
  await expect(dad.getByRole("heading", { name: /invited you$/ })).toBeVisible();
  await dad.goto("/invite");
  await expect(dad.getByRole("heading", { name: "This invite doesn\u2019t work any more" })).toBeVisible();
});
