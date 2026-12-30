import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { database as admin, PHONE } from "./twoPhones";

/** A session that ends somewhere else (P3-20, #1863), in two browsers signed in to one account. */
test.use({ viewport: PHONE, storageState: { cookies: [], origins: [] } });

const made: string[] = [];
test.afterAll(async () => {
  for (const id of made) await admin.auth.admin.deleteUser(id);
});

async function account() {
  const email = `session-ended-${crypto.randomUUID().slice(0, 8)}@example.com`;
  const password = crypto.randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  made.push(data.user.id);
  await admin.from("accounts").update({ display_name: "Ann" }).eq("id", data.user.id);
  return { id: data.user.id, email, password };
}
async function signedIn(browser: Browser, { email, password }: { email: string; password: string }): Promise<Page> {
  const page = await (await browser.newContext({ viewport: PHONE, storageState: { cookies: [], origins: [] } })).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: "Use a password" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("link", { name: "You" }).first()).toBeVisible();
  return page;
}
const toSignIn = (page: Page) => page.getByRole("link", { name: "Sign up or sign in" });
const sessionCookies = async (page: Page) => (await page.context().cookies()).filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name)).length;

/** The sign-in page, there to use, and nothing left of the old session. */
async function reachesSignIn(page: Page) {
  await page.goto("/");
  await toSignIn(page).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByLabel("Email")).toBeVisible();
  expect(await sessionCookies(page)).toBe(0);
}

test("signing out in one browser leaves the other one signed in", async ({ browser }) => {
  const who = await account();
  const [computer, phone] = [await signedIn(browser, who), await signedIn(browser, who)];
  await computer.goto("/you");
  await computer.getByRole("button", { name: "Sign out" }).click();
  await expect(toSignIn(computer)).toBeVisible();
  await phone.goto("/");
  await expect(phone.getByRole("link", { name: "You" }).first()).toBeVisible();
});

/** Every session the account has, ended the way a sign-out everywhere ends them. */
async function endAll({ email, password }: { email: string; password: string }) {
  const other = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await other.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return other.auth.signOut({ scope: "global" });
}
type Account = Awaited<ReturnType<typeof account>>;
const ENDINGS: Record<string, (who: Account) => Promise<{ error: unknown }>> = {
  "signing out everywhere": endAll,
  "a new password": ({ id }) => admin.auth.admin.updateUserById(id, { password: crypto.randomUUID() }),
  "a ban": ({ id }) => admin.auth.admin.updateUserById(id, { ban_duration: "24h" }),
  "deleting the account": ({ id }) => admin.auth.admin.deleteUser(id),
};
for (const [how, end] of Object.entries(ENDINGS)) {
  test(`a session ended by ${how} still gets to the sign-in page`, async ({ browser }) => {
    const who = await account();
    const phone = await signedIn(browser, who);
    expect((await end(who)).error).toBeNull();
    await reachesSignIn(phone);
  });
}
