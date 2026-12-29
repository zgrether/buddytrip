import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page, type Route } from "@playwright/test";

/** Signed out to a saved game (GAME_LOOP.md section 5b), on a phone, and what the sign-in page says when it can't. */
test.use({ viewport: { width: 390, height: 844 }, storageState: { cookies: [], origins: [] } });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const made: string[] = [];
const newEmail = () => `signed-out-${crypto.randomUUID().slice(0, 8)}@example.com`;
test.afterAll(async () => {
  for (const id of made) await admin.auth.admin.deleteUser(id);
});

/** The stack sends no email, so asking for a code is answered here. The code itself is a real one, and so is checking it. */
const emailsAre = (page: Page, answer: (route: Route) => Promise<void>) => page.route("**/auth/v1/otp**", answer);
const sent = (route: Route) => route.fulfill({ json: {} });
const refused = (status: number, error_code: string, msg: string) => (route: Route) => route.fulfill({ status, json: { code: status, error_code, msg } });
async function codeFor(email: string): Promise<string> {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  made.push(data.user.id);
  return data.properties.email_otp;
}

const cell = (page: Page, name: string, round: number) => page.getByRole("gridcell", { name: new RegExp(`^${name}, Round ${round}:`) });
async function enter(page: Page, digits: string) {
  for (const key of [...digits, "Next"]) await page.getByLabel("Keypad").getByRole("button", { name: key, exact: true }).click();
}
async function keepScore(page: Page, names: string[], scores: string[] = []) {
  await page.goto("/");
  await page.getByRole("button", { name: "Keep score", exact: true }).click();
  for (const name of names) {
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("dialog", { name: "Add a name" }).getByRole("textbox").fill(name);
    await page.keyboard.press("Enter");
  }
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page).toHaveURL("/sheet");
  for (const score of scores) await enter(page, score);
}
async function signIn(page: Page, email: string) {
  await emailsAre(page, sent);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText(`We sent a 6-digit code to ${email}.`)).toBeVisible();
  await page.getByLabel("6-digit code").pressSequentially(await codeFor(email));
}
const isMe = (page: Page, name: string | RegExp) => page.getByRole("radio", { name }).click();
const save = (page: Page) => page.getByRole("button", { name: "Save the game" }).click();

test("signed out to a saved game, through a refresh, a wrong code and a reply that never came", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => /\/api\/trpc|\/auth\/v1|\/rest\/v1|\/realtime/.test(r.url()) && asked.push(r.url()));
  await keepScore(page, ["Zed", "Mom", "Dad"], ["12", "20", "8", "15"]);
  await page.reload();
  await expect(cell(page, "Zed", 2)).toHaveAccessibleName("Zed, Round 2: 15");
  await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(0);
  expect(asked, "the free sheet asks no server").toEqual([]);

  await page.getByRole("link", { name: "Sign up" }).first().click();
  await expect(page.getByRole("heading", { name: "Save this game" })).toBeVisible();
  const email = newEmail();
  await emailsAre(page, sent);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  const code = await codeFor(email);
  // Reading the email in another app can load the page again.
  await page.reload();
  await page.getByLabel("6-digit code").pressSequentially(code === "111111" ? "222222" : "111111");
  await expect(page.getByText("That code is wrong or too old.")).toBeVisible();
  await page.getByLabel("6-digit code").pressSequentially(code);

  await expect(page.getByRole("heading", { name: "Which one is you?" })).toBeVisible();
  let lost = 0;
  await page.route("**/api/trpc/play.saveFreeSheet**", async (route) => {
    await route.fetch();
    lost++;
    await route.abort();
  }, { times: 1 });
  await isMe(page, "Zed");
  await save(page);
  await expect(page.getByText("The game wasn\u2019t saved. It\u2019s still on this phone.")).toBeVisible();
  expect(lost).toBe(1);
  // The next visit sends it again, with the same answer.
  await page.goto("/");
  await expect(page).toHaveURL(/\/game\//);
  await expect(cell(page, "Zed", 2)).toHaveAccessibleName("Zed, Round 2: 15");
  await expect(page.getByRole("link", { name: "Settings" })).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("link", { name: /Zed 27/ })).toHaveCount(1);
  await page.goto("/you");
  await expect(page.getByRole("heading", { name: "Zed" })).toBeVisible();
});

test("someone who isn't playing says their name, and the sheet's name comes along", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Keep score", exact: true }).click();
  await page.getByRole("button", { name: /^Game name/ }).click();
  await page.getByRole("textbox", { name: "Game name" }).fill("Darts");
  await page.keyboard.press("Enter");
  for (const name of ["Ann", "Bob", "Cat", "Dee"]) {
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("dialog", { name: "Add a name" }).getByRole("textbox").fill(name);
    await page.keyboard.press("Enter");
  }
  await expect(page.getByRole("button", { name: "Add", exact: true }), "four is the most").toHaveCount(0);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("link", { name: "Sign up" }).first().click();
  await signIn(page, newEmail());
  await isMe(page, "I\u2019m not playing");
  await save(page);
  await page.getByRole("textbox", { name: "What\u2019s your name?" }).fill("Gina");
  await save(page);
  await expect(page).toHaveURL(/\/game\//);
  await expect(page.getByRole("heading", { name: "Darts" })).toBeVisible();
  await page.goto("/you");
  await expect(page.getByRole("heading", { name: "Gina" })).toBeVisible();
});

test("someone who has a name keeps it: every screen shows it, and not the one typed on the sheet (#1824)", async ({ page }) => {
  const email = newEmail();
  await codeFor(email);
  await admin.from("accounts").update({ display_name: "Zach" }).eq("id", made.at(-1)!);
  await keepScore(page, ["player a", "player b"], ["5", "30"]);
  await page.getByRole("link", { name: "Sign up" }).first().click();
  await signIn(page, email);
  await isMe(page, "player b");
  await save(page);
  await expect(page).toHaveURL(/\/game\//);
  const url = page.url();
  const nobody = () => expect(page.getByText("player b")).toHaveCount(0);
  await expect(page.getByRole("gridcell", { name: "Zach: 30" })).toBeVisible();
  await nobody();
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Zach 30.*player a 5/ })).toBeVisible();
  await page.goto(url);
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "player a", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "player a" }).getByRole("textbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Zach", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Zach" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Zach" }).getByRole("textbox"), "that name is the account's").toHaveCount(0);
  await page.keyboard.press("Escape");
  await nobody();
  await page.getByRole("button", { name: /^Finish game Zach wins with 30/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Finish game", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Zach won" })).toBeVisible();
  await nobody();
  await page.goto("/you/games");
  await expect(page.getByRole("listitem")).toContainText("Zach won");
});

const dontSave = async (page: Page) => {
  await page.getByRole("button", { name: "Don\u2019t save it" }).click();
  const ask = page.getByRole("dialog", { name: "Don\u2019t save it?" });
  await expect(ask.getByText("This sheet\u2019s names and scores will be deleted.")).toBeVisible();
  return ask;
};

test("Don't save it asks, deletes the sheet and goes on: to the name of a new account, then Home for one that has it", async ({ page }) => {
  const saves: string[] = [];
  page.on("request", (r) => r.url().includes("play.saveFreeSheet") && saves.push(r.url()));
  const email = newEmail();
  await keepScore(page, ["Ann"], ["7"]);
  await page.getByRole("link", { name: "Sign up" }).first().click();
  await signIn(page, email);
  await (await dontSave(page)).getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Which one is you?" }), "Cancel keeps it").toBeVisible();
  await (await dontSave(page)).getByRole("button", { name: "Don\u2019t save it" }).click();
  await page.getByRole("textbox", { name: "What\u2019s your name?" }).fill("Ann");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL("/");

  await page.context().clearCookies();
  await keepScore(page, ["Bo"], ["9"]);
  await page.getByRole("link", { name: "Sign up" }).first().click();
  await signIn(page, email);
  await (await dontSave(page)).getByRole("button", { name: "Don\u2019t save it" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Which one is you?" })).toHaveCount(0);
  expect(saves).toEqual([]);
});

test("on a computer: back goes one step at a time, and from the first to the score sheet", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 });
  await keepScore(page, ["Ann"], ["7"]);
  await page.getByRole("link", { name: "Sign up" }).first().click();
  await expect(page.getByRole("heading", { name: "Sign up or sign in" })).toBeVisible();
  const back = page.getByLabel("Back");
  const first = page.getByRole("heading", { name: "Save this game" });
  await emailsAre(page, sent);
  await page.getByLabel("Email").fill("someone@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await back.click();
  await expect(first).toBeVisible();
  await page.getByRole("button", { name: "Use a password" }).click();
  for (const [link, heading] of [["Create an account", "Create an account"], ["Forgot your password?", "Reset your password"]]) {
    await page.getByRole("button", { name: link }).click();
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await back.click();
    await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  }
  await back.click();
  await expect(first).toBeVisible();
  await back.click();
  await expect(page).toHaveURL("/sheet");
  await expect(cell(page, "Ann", 1)).toHaveAccessibleName("Ann, Round 1: 7");
});

test("a new account with no sheet says its name, and then goes where it was going", async ({ page }) => {
  await page.goto("/you");
  await expect(page).toHaveURL("/login?next=%2Fyou");
  await signIn(page, newEmail());
  await expect(page.getByRole("heading", { name: "What\u2019s your name?" })).toBeVisible();
  await page.goto("/");
  await expect(page, "leaving doesn't skip it").toHaveURL("/welcome");
  await page.goto("/welcome?next=%2Fyou");
  await page.getByRole("textbox").fill("Newt");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL("/you");
  await expect(page.getByRole("heading", { name: "Newt" })).toBeVisible();
});

test("Keep scoring goes back to an unfinished sheet, and Start over clears it", async ({ page }) => {
  await keepScore(page, ["Ann"], ["7"]);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByRole("button", { name: "Keep score", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Keep scoring", exact: true }).click();
  await expect(cell(page, "Ann", 1)).toHaveAccessibleName("Ann, Round 1: 7");
  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start over" }).click();
  await expect(page.getByRole("dialog", { name: "Who\u2019s playing" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeDisabled();
});

test("what the sign-in page says when it can't", async ({ page }) => {
  const ask = async () => {
    await page.getByLabel("Email").fill("someone@example.com");
    await page.getByRole("button", { name: "Email me a code" }).click();
  };
  await page.goto("/login");
  await emailsAre(page, refused(429, "over_email_send_rate_limit", "email rate limit exceeded"));
  await ask();
  await expect(page.getByRole("heading", { name: "No more codes right now" })).toBeVisible();
  await expect(page.getByLabel("6-digit code"), "none was sent").toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await page.getByRole("button", { name: "Use a password" }).click();
  await expect(page.getByLabel("Password")).toBeVisible();

  await page.goto("/login");
  await page.unroute("**/auth/v1/otp**");
  await emailsAre(page, refused(403, "hook_error", "sign_ups_closed"));
  await ask();
  await expect(page.getByText("New accounts aren\u2019t open yet.")).toBeVisible();
  await page.unroute("**/auth/v1/otp**");
  await emailsAre(page, sent);
  await ask();
  await page.unroute("**/auth/v1/otp**");
  await emailsAre(page, refused(429, "over_email_send_rate_limit", "For security purposes, you can only request this after 41 seconds."));
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByText("Try again in 41 seconds.")).toBeVisible();
  await expect(page.getByLabel("6-digit code"), "the first code still works").toBeVisible();

  await page.goto("/auth/callback?error=access_denied&error_description=The+user+denied&next=%2Fyou");
  await expect(page).toHaveURL("/login?problem=google&next=%2Fyou");
  await expect(page.getByText("Google didn\u2019t sign you in.")).toBeVisible();
});

test("a password: making an account checks the address with a code, and a wrong one says so", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Use a password" }).click();
  await page.getByLabel("Email").fill("nobody@example.com");
  await page.getByLabel("Password").fill("not-the-one");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Wrong email or password.")).toBeVisible();

  const email = newEmail();
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.route("**/auth/v1/signup**", (route) => route.fulfill({ json: { id: crypto.randomUUID(), email, identities: [{}] } }));
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("a-good-one");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page.getByText(`We sent a 6-digit code to ${email}.`)).toBeVisible();
  await page.getByLabel("6-digit code").pressSequentially(await codeFor(email));
  await expect(page.getByRole("heading", { name: "What\u2019s your name?" })).toBeVisible();
});
