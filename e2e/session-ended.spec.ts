import { expect, test, type Browser, type Page, type Route } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { deleteTestCrew } from "../src/__tests__/helpers/sweepLeakedCrews";
import { call, cell, database as admin, PHONE, press, score, total } from "./twoPhones";

/** A session that ends somewhere else (P3-20, #1863), in two browsers signed in to one account. */
test.use({ viewport: PHONE, storageState: { cookies: [], origins: [] } });

const made: string[] = [];
const crews: string[] = [];
test.afterAll(async () => {
  for (const id of crews) await deleteTestCrew(admin, id);
  for (const id of made) await admin.auth.admin.deleteUser(id);
});

async function account(name = "Ann") {
  const email = `session-ended-${crypto.randomUUID().slice(0, 8)}@example.com`;
  const password = crypto.randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  made.push(data.user.id);
  await admin.from("accounts").update({ display_name: name }).eq("id", data.user.id);
  return { id: data.user.id, email, password };
}
async function signIn(page: Page, { email, password }: { email: string; password: string }) {
  // The page may have only just loaded, and a tap before it's ready does nothing.
  await expect(async () => {
    await page.getByRole("button", { name: "Use a password" }).click({ timeout: 1_000 });
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible({ timeout: 500 });
  }).toPass();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
async function signedIn(browser: Browser, who: { email: string; password: string }): Promise<Page> {
  const page = await (await browser.newContext({ viewport: PHONE, storageState: { cookies: [], origins: [] } })).newPage();
  await page.goto("/login");
  await signIn(page, who);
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

/** The hour is up: this browser's copy of the token has run out, so the next thing it asks for has to renew it. */
async function hourIsUp(page: Page) {
  const context = page.context();
  const parts = (await context.cookies()).filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  const session = JSON.parse(Buffer.from(parts.map((c) => c.value).join("").replace(/^base64-/, ""), "base64url").toString());
  session.expires_at = Math.floor(Date.now() / 1000) - 10;
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const size = Math.ceil(value.length / parts.length);
  await context.addCookies(parts.map((c, i) => ({ ...c, value: value.slice(i * size, (i + 1) * size) })));
}
const kept = (page: Page) => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith("pmdf.entries")).flatMap(([, v]) => Object.values(JSON.parse(v) as Record<string, { label: string; value: number }>).map((e) => `${e.label}: ${e.value}`)).sort());
const inDatabase = async (gameId: string) => ((await admin.from("score_entries").select("unit_label, value").eq("game_id", gameId).throwOnError()).data ?? []).map((s) => `${s.unit_label}: ${s.value}`).sort();
const newPassword = async (who: Account) => {
  who.password = crypto.randomUUID();
  expect((await admin.auth.admin.updateUserById(who.id, { password: who.password })).error).toBeNull();
};
const signInPage = (gameId: string) => new RegExp(`/login\\?next=%2Fgame%2F${gameId}$`);
/** What the middleware answers for someone who isn't signed in. */
const REFUSED = { status: 401, json: { error: { json: { message: "UNAUTHORIZED", code: -32001, data: { code: "UNAUTHORIZED", httpStatus: 401 } } } } };
async function sheet(page: Page) {
  const gameId = crypto.randomUUID();
  await call(page, "play.start", { gameId, crewId: null, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { name: "Cards", players: ["Ann", "Mom"].map((name, seat) => ({ id: crypto.randomUUID(), name, seat, isMe: !seat })) } });
  await page.goto(`/game/${gameId}`);
  await expect(cell(page, "Ann", 1)).toBeVisible();
  return gameId;
}

test.describe("while scoring", () => {
  test("a score sheet goes to sign-in and back to the same game, with what was entered and what was only typed", async ({ browser }) => {
    const who = await account();
    const phone = await signedIn(browser, who);
    const gameId = await sheet(phone);
    await score(phone, "Ann", 1, "12");
    await expect.poll(() => inDatabase(gameId)).toEqual(["1: 12"]);
    await newPassword(who);
    await hourIsUp(phone);
    let letGo!: () => void;
    const typed = new Promise<void>((r) => (letGo = r));
    await phone.route(/play\.setScore/, async (route) => {
      await typed;
      await route.continue();
    });
    await score(phone, "Mom", 1, "30");
    await press(phone, "7");
    expect(await kept(phone), "the 7 is only typed").toEqual(["1: 30"]);
    letGo();
    await expect(phone).toHaveURL(signInPage(gameId));
    expect(await kept(phone)).toEqual(["1: 30", "2: 7"]);
    await signIn(phone, who);
    await expect(phone).toHaveURL(`/game/${gameId}`);
    await expect.poll(() => inDatabase(gameId)).toEqual(["1: 12", "1: 30", "2: 7"]);
    await expect(total(phone, "Ann")).toHaveAccessibleName("Ann: 19");
    expect(await kept(phone)).toEqual([]);
  });

  test("golf too, with a score that was only tapped", async ({ browser }) => {
    const who = await account();
    const phone = await signedIn(browser, who);
    const gameId = crypto.randomUUID();
    const labels = Array.from({ length: 9 }, (_, i) => String(i + 1));
    await call(phone, "play.start", { gameId, crewId: null, gameTypeId: "gtt_stroke_play", setup: { name: "Round", scorecardSchema: { units: { count: 9, labels } }, players: [{ id: crypto.randomUUID(), name: "Ann", seat: 0, isMe: true }] } });
    await phone.goto(`/game/${gameId}`);
    const box = (hole: number) => phone.getByRole("button", { name: new RegExp(`^Ann, Hole ${hole}:`) });
    await expect(box(1)).toBeVisible();
    await newPassword(who);
    await hourIsUp(phone);
    let letGo!: () => void;
    const tapped = new Promise<void>((r) => (letGo = r));
    await phone.route(/play\.setScore/, async (route) => {
      await tapped;
      await route.continue();
    });
    await press(phone, "5", "Next hole");
    await expect(box(2)).toBeVisible();
    await press(phone, "4");
    expect(await kept(phone), "the 4 is only tapped").toEqual(["1: 5"]);
    letGo();
    await expect(phone).toHaveURL(signInPage(gameId));
    expect(await kept(phone)).toEqual(["1: 5", "2: 4"]);
    await signIn(phone, who);
    await expect(phone).toHaveURL(`/game/${gameId}`);
    await expect.poll(() => inDatabase(gameId)).toEqual(["1: 5", "2: 4"]);
  });

  test("nobody answering sends no one to sign-in, and the score is saved once somebody does", async ({ browser }) => {
    const who = await account();
    const phone = await signedIn(browser, who);
    // The auth client tries for most of a minute before it says it couldn't, and only then is there anything to decide.
    await phone.clock.install();
    const gameId = await sheet(phone);
    await hourIsUp(phone);
    const NO_ANSWER: ((route: Route) => Promise<void>)[] = [
      (route) => route.abort("internetdisconnected"),
      (route) => route.abort("timedout"),
      (route) => route.fulfill({ status: 503, json: { code: 503, msg: "unavailable" } }),
      (route) => route.fulfill({ status: 429, json: { code: 429, error_code: "over_request_rate_limit", msg: "too many" } }),
      (route) => route.fulfill({ status: 403, contentType: "text/html", body: "<html>Sign in to the hotel's Wi-Fi</html>" }),
    ];
    let asked = 0;
    // The server here can reach Auth, and would renew the session for them on any other request.
    const left: string[] = [];
    await phone.route((url) => url.port !== "" && !url.pathname.startsWith("/realtime"), (route) => {
      const request = route.request();
      if (request.isNavigationRequest()) left.push(request.url());
      if (request.url().includes("/auth/v1/token")) return NO_ANSWER[asked++ % NO_ANSWER.length](route);
      return request.url().includes("/api/trpc/") ? route.fulfill(REFUSED) : route.abort();
    });
    await score(phone, "Ann", 1, "12");
    await expect.poll(async () => {
      await phone.clock.runFor(5_000);
      return asked;
    }, { intervals: [100], timeout: 20_000 }).toBeGreaterThanOrEqual(16);
    for (let i = 0; i < 5; i++) {
      await phone.clock.runFor(1_000);
      await phone.waitForTimeout(100);
    }
    expect(left).toEqual([]);
    await expect(cell(phone, "Ann", 1)).toHaveAccessibleName("Ann, Round 1: 12, not saved");
    expect(await kept(phone)).toEqual(["1: 12"]);
    expect(await sessionCookies(phone)).toBeGreaterThan(0);
    await phone.unrouteAll();
    await phone.getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => inDatabase(gameId)).toEqual(["1: 12"]);
    await expect.poll(() => kept(phone)).toEqual([]);
  });

  test("two tabs renewing at once both stay, and both scores are saved", async ({ browser }) => {
    const who = await account();
    const one = await signedIn(browser, who);
    const gameId = await sheet(one);
    const two = await one.context().newPage();
    await two.goto(`/game/${gameId}`);
    await expect(cell(two, "Mom", 1)).toBeVisible();
    await cell(two, "Mom", 1).click();
    await press(one, "1");
    await press(two, "2");
    await hourIsUp(one);
    // Each one's first try is refused, so the tabs themselves renew, and not only the server on their way through it.
    const left: string[] = [];
    for (const page of [one, two]) page.on("framenavigated", (f) => void left.push(f.url()));
    let renewals = 0;
    one.context().on("request", (r) => void (/auth\/v1\/token/.test(r.url()) && renewals++));
    for (const page of [one, two]) await page.route(/play\.setScore/, (route) => route.fulfill(REFUSED), { times: 1 });
    await Promise.all([press(one, "Next"), press(two, "Next")]);
    await expect.poll(() => inDatabase(gameId)).toEqual(["1: 1", "1: 2"]);
    await one.waitForTimeout(2_000);
    expect(renewals).toBeGreaterThanOrEqual(2);
    expect(left).toEqual([]);
    await one.reload();
    await expect(cell(one, "Mom", 1)).toHaveAccessibleName("Mom, Round 1: 2");
  });

  test("signing out in one tab sends a game open in another to sign-in", async ({ browser }) => {
    const who = await account();
    const game = await signedIn(browser, who);
    const gameId = await sheet(game);
    const you = await game.context().newPage();
    await you.goto("/you");
    await you.getByRole("button", { name: "Sign out" }).click();
    await expect(toSignIn(you)).toBeVisible();
    await expect(game).toHaveURL(signInPage(gameId));
  });

  test("somebody else signing in on that phone doesn't see or send the first one's scores", async ({ browser }) => {
    const [ann, bob] = [await account("Ann"), await account("Bob")];
    const [phone, bobs] = [await signedIn(browser, ann), await signedIn(browser, bob)];
    // Both of them play in it, so Bob may open it and score in it.
    const { id: crewId } = await call<{ id: string }>(phone, "crews.create", { name: `Shared phone ${Date.now()}` });
    crews.push(crewId);
    const annsPlace = (await call<{ id: string; myPersonId: string }[]>(phone, "crews.mine", null, true)).find((c) => c.id === crewId)!.myPersonId;
    const { id: bobsPlace } = await call<{ id: string }>(phone, "people.add", { crewId, name: "Bob", email: bob.email });
    const { token } = await call<{ token: string }>(phone, "crewInvites.forPerson", { personId: bobsPlace });
    await call(bobs, "crewInvites.accept", { token });
    const gameId = crypto.randomUUID();
    await call(phone, "play.start", { gameId, crewId, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { name: "Cards", players: [annsPlace, bobsPlace].map((personId, seat) => ({ id: crypto.randomUUID(), personId, seat })) } });
    await phone.goto(`/game/${gameId}`);
    await expect(cell(phone, "Ann", 1)).toBeVisible();

    await newPassword(ann);
    await hourIsUp(phone);
    await score(phone, "Ann", 1, "12");
    await expect(phone).toHaveURL(signInPage(gameId));
    const sent: string[] = [];
    phone.on("request", (r) => void (r.url().includes("play.setScore") && sent.push(r.url())));

    await signIn(phone, bob);
    await expect(phone).toHaveURL(`/game/${gameId}`);
    await expect(cell(phone, "Ann", 1)).toHaveAccessibleName("Ann, Round 1: empty");
    await expect(phone.getByRole("link", { name: "Settings" }), "it's Ann who runs it").toHaveCount(0);
    await phone.waitForTimeout(2_000);
    await expect(total(phone, "Ann")).toHaveAccessibleName("Ann: 0");
    expect([sent, await inDatabase(gameId), await kept(phone)]).toEqual([[], [], ["1: 12"]]);

    // Still there for Ann.
    await phone.goto("/you");
    await phone.getByRole("button", { name: "Sign out" }).click();
    await toSignIn(phone).click();
    await signIn(phone, ann);
    await expect.poll(() => inDatabase(gameId)).toEqual(["1: 12"]);
    await expect.poll(() => kept(phone)).toEqual([]);
  });
});

/** In the middle of something (P3-17, #1868): they stay, the card says so by the button, and what was typed comes back. */
test.describe("not while scoring", () => {
  const CARD = "You\u2019re signed out. Sign in again to save this.";
  const card = (page: Page) => page.getByRole("alert").filter({ hasText: CARD });
  const typedKept = (page: Page) => page.evaluate(() => sessionStorage.getItem("pmdf.kept.v1"));
  /** The card is above this button, close by, and neither covers the other. */
  async function sitsAbove(page: Page, button: ReturnType<Page["getByRole"]>) {
    await expect(card(page)).toHaveCount(1);
    await expect(card(page)).toBeInViewport({ ratio: 1 });
    await expect(button).toBeInViewport({ ratio: 1 });
    const [above, below] = [(await card(page).boundingBox())!, (await button.boundingBox())!];
    const gap = below.y - (above.y + above.height);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(40);
  }
  async function ended(browser: Browser, open: (page: Page) => Promise<unknown>) {
    const who = await account();
    const phone = await signedIn(browser, who);
    const at = await open(phone);
    await newPassword(who);
    await hourIsUp(phone);
    return { who, phone, at };
  }
  const signBackIn = async (page: Page, who: Account) => {
    await card(page).getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    await signIn(page, who);
  };
  /** The server's own word for it is nowhere, whatever happened on the way. */
  const neverSays = (page: Page) => expect(page.getByText("UNAUTHORIZED")).toHaveCount(0);

  test("a button: Play again on a finished game", async ({ browser }) => {
    const { who, phone, at } = await ended(browser, async (page) => {
      const gameId = await sheet(page);
      await score(page, "Ann", 1, "12");
      await expect.poll(() => inDatabase(gameId)).toEqual(["1: 12"]);
      await call(page, "play.finish", { gameId });
      await page.goto(`/game/${gameId}`);
      await expect(page.getByRole("button", { name: "Play again" })).toBeEnabled();
      return gameId;
    });
    const again = phone.getByRole("button", { name: "Play again" });
    await again.click();
    await sitsAbove(phone, again);
    await neverSays(phone);
    await signBackIn(phone, who);
    await expect(phone).toHaveURL(`/game/${at}`);
    await expect(card(phone)).toHaveCount(0);
    await again.click();
    await expect(phone).not.toHaveURL(`/game/${at}`);
  });

  test("a game's Settings: the card is at the bottom, and a name typed there comes back", async ({ browser }) => {
    const { who, phone, at } = await ended(browser, async (page) => {
      const gameId = await sheet(page);
      await page.goto(`/game/${gameId}/settings`);
      await expect(page.getByRole("button", { name: "Game name: Cards" })).toBeVisible();
      return gameId;
    });
    await phone.getByRole("button", { name: "Game name: Cards" }).click();
    await phone.getByRole("textbox", { name: "Game name" }).fill("Rummy night");
    await phone.keyboard.press("Enter");
    await expect(card(phone)).toBeInViewport({ ratio: 1 });
    const { y, height } = (await card(phone).boundingBox())!;
    expect(PHONE.height - y - height).toBeLessThan(40);
    await neverSays(phone);
    await signBackIn(phone, who);
    await expect(phone).toHaveURL(`/game/${at}/settings`);
    const name = phone.getByRole("textbox", { name: "Game name" });
    await expect(name).toHaveValue("Rummy night");
    await name.press("Enter");
    await expect.poll(async () => (await admin.from("games").select("name").eq("id", at as string).single()).data?.name).toBe("Rummy night");
  });

  test("a sheet: Special rules opens again with what was typed, and the card is above Done", async ({ browser }) => {
    const { who, phone, at } = await ended(browser, async (page) => {
      const gameId = await sheet(page);
      await page.goto(`/game/${gameId}/settings`);
      await page.getByRole("button", { name: /^Special rules/ }).click();
      return gameId;
    });
    const rules = phone.getByRole("textbox", { name: "Special rules" });
    const done = phone.getByRole("dialog", { name: "Special rules" }).getByRole("button", { name: "Done" });
    await rules.fill("Aces are high");
    await done.click();
    await sitsAbove(phone, done);
    await expect(rules).toHaveValue("Aces are high");
    // It can be closed all the same, and then the page has the card and the sheet still has the rules.
    await done.click();
    await expect(phone.getByRole("dialog")).toHaveCount(0);
    await expect(card(phone)).toHaveCount(1);
    await phone.getByRole("button", { name: /^Special rules/ }).click();
    await expect(rules).toHaveValue("Aces are high");
    await sitsAbove(phone, done);
    await neverSays(phone);
    await signBackIn(phone, who);
    await expect(phone).toHaveURL(new RegExp(`/game/${at}/settings#rules$`));
    await expect(rules).toHaveValue("Aces are high");
    expect(await typedKept(phone)).toBeNull();
    await done.click();
    await expect.poll(async () => (await admin.from("games").select("rules_for_today").eq("id", at as string).single()).data?.rules_for_today).toBe("Aces are high");
  });

  test.describe("a form: New crew", () => {
    const form = (page: Page) => page.getByRole("dialog", { name: "New crew" });
    const make = (page: Page) => form(page).getByRole("button", { name: "Make the crew" });
    async function filled(page: Page) {
      await page.goto("/crews");
      await page.getByRole("button", { name: "+ New crew" }).click();
      await form(page).getByLabel("Name", { exact: true }).fill("Sunday cards");
      await page.getByRole("button", { name: "+ Add someone" }).click();
      const person = page.getByRole("dialog", { name: "Add someone" });
      await person.getByLabel("Name", { exact: true }).fill("Dad");
      await person.getByLabel("Email").fill("dad@example.com");
      await person.getByRole("button", { name: "Save" }).click();
      await expect(person).toHaveCount(0);
    }

    test("all of it comes back, and then it's kept nowhere", async ({ browser }) => {
      const { who, phone } = await ended(browser, filled);
      await make(phone).click();
      await sitsAbove(phone, make(phone));
      await neverSays(phone);
      expect(await typedKept(phone), "not before they go").toBeNull();
      await signBackIn(phone, who);
      await expect(form(phone).getByLabel("Name", { exact: true })).toHaveValue("Sunday cards");
      await expect(form(phone).getByRole("button", { name: "Dad" })).toBeVisible();
      expect(await typedKept(phone)).toBeNull();
      expect(await phone.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain("dad@example.com");
      await make(phone).click();
      await expect(phone).toHaveURL(/\/crews\/[0-9a-f-]{36}\/members$/);
      crews.push(phone.url().split("/").at(-2)!);
    });

    test("typing in it when the session ends sends nobody away, and nobody else gets it", async ({ browser }) => {
      const { phone } = await ended(browser, async (page) => {
        await filled(page);
        await page.getByRole("button", { name: "+ Add someone" }).click();
      });
      const person = phone.getByRole("dialog", { name: "Add someone" });
      await person.getByLabel("Name", { exact: true }).fill("Mom");
      // The email is checked as it's typed, which is refused.
      await person.getByLabel("Email").fill("mom@example.com");
      await sitsAbove(phone, person.getByRole("button", { name: "Save" }));
      await expect(person.getByLabel("Email")).toHaveValue("mom@example.com");
      await card(phone).getByRole("button", { name: "Sign in" }).click();
      await expect(phone).toHaveURL(/\/login\?next=%2Fcrews$/);
      expect(await typedKept(phone)).toContain("mom@example.com");
      await signIn(phone, await account("Bob"));
      await expect(phone).toHaveURL("/crews");
      await expect(phone.getByRole("button", { name: "+ New crew" })).toBeVisible();
      await expect(phone.getByRole("dialog")).toHaveCount(0);
      expect(await phone.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain("mom@example.com");
    });
  });

  test("leaving the page takes the card with it, and the next page asks them to sign in", async ({ browser }) => {
    const { phone, at } = await ended(browser, async (page) => {
      const gameId = await sheet(page);
      await page.goto(`/game/${gameId}/settings`);
      return gameId;
    });
    await phone.getByRole("radio", { name: "Low score wins" }).or(phone.getByRole("radiogroup").getByRole("radio", { checked: false })).first().click();
    await expect(card(phone)).toHaveCount(1);
    await phone.getByRole("link", { name: "Back" }).click();
    await expect(phone).toHaveURL(signInPage(at as string));
    await expect(card(phone)).toHaveCount(0);
  });

  test("signing in again in another tab takes the card away", async ({ browser }) => {
    const { who, phone } = await ended(browser, async (page) => {
      const gameId = await sheet(page);
      await page.goto(`/game/${gameId}/settings`);
      await page.getByRole("button", { name: /^Special rules/ }).click();
    });
    await phone.getByRole("textbox", { name: "Special rules" }).fill("Aces are high");
    await phone.getByRole("dialog").getByRole("button", { name: "Done" }).click();
    await expect(card(phone)).toHaveCount(1);
    const other = await phone.context().newPage();
    await other.goto("/login");
    await signIn(other, who);
    await expect(card(phone)).toHaveCount(0);
    await expect(phone.getByRole("textbox", { name: "Special rules" })).toHaveValue("Aces are high");
  });
});

test.describe("on an invite, which has ways to sign in of its own", () => {
  /** A crew with an invite for Dad, and someone else with their session over and the invite still on the screen. */
  async function invited(browser: Browser, { mine = false, link = false } = {}) {
    const [admins, who] = [await account("Mom"), await account("Rick")];
    const mom = await signedIn(browser, admins);
    const { id: crewId } = await call<{ id: string }>(mom, "crews.create", { name: "Mom & me" });
    crews.push(crewId);
    let token: string;
    if (link) ({ token } = await call<{ token: string }>(mom, "crewInvites.crewLink", { crewId }));
    else {
      const email = mine ? who.email : `dad-${crypto.randomUUID().slice(0, 8)}@example.com`;
      const { id: personId } = await call<{ id: string }>(mom, "people.add", { crewId, name: "Dad", email });
      ({ token } = await call<{ token: string }>(mom, "crewInvites.forPerson", { personId }));
    }
    const phone = await signedIn(browser, who);
    const address = `/invite?token=${token}`;
    await phone.goto(address);
    return { who, phone, crewId, address, people: async () => (await admin.from("people").select("name, state").eq("crew_id", crewId).eq("state", link ? "suggested" : "active").neq("name", "Mom").throwOnError()).data };
  }
  const end = async (who: Account, phone: Page) => {
    await newPassword(who);
    await hourIsUp(phone);
  };
  const notSaved = (page: Page) => page.getByText(/wasn\u2019t saved/);

  for (const [name, mine] of [["Join", true], ["Yes, I\u2019m Dad", false]] as const) {
    test(`${name}: the page as it is signed out, and the same invite once they sign in`, async ({ browser }) => {
      const { who, phone, crewId, address } = await invited(browser, { mine });
      const button = phone.getByRole("button", { name, exact: true });
      await expect(button).toBeVisible();
      await end(who, phone);
      await button.click();
      await expect(phone.getByText("joining Mom & me")).toBeVisible();
      await expect(phone.getByRole("button", { name: "Email me a code" })).toBeVisible();
      await expect(notSaved(phone)).toHaveCount(0);
      await expect(phone).toHaveURL(address);
      expect(await sessionCookies(phone)).toBe(0);
      await signIn(phone, who);
      await button.click();
      await expect(phone).toHaveURL(new RegExp(`/crews/${crewId}`));
    });
  }

  test("Ask to join: straight to the ways to sign in, and it's asked once they have", async ({ browser }) => {
    const { who, phone, address, people } = await invited(browser, { link: true });
    const ask = phone.getByRole("button", { name: "Ask to join" });
    await expect(ask).toBeVisible();
    await end(who, phone);
    await ask.click();
    await expect(phone.getByText("Sign up or sign in first.")).toBeVisible();
    await expect(phone).toHaveURL(`${address}#sign-in`);
    expect(await people(), "nothing was asked yet").toEqual([]);
    await signIn(phone, who);
    await ask.click();
    await expect(phone.getByRole("heading", { name: "Asked to join" })).toBeVisible();
    expect(await people()).toMatchObject([{ name: "Rick" }]);
  });

  test("refused with the session still alive, the page stays, and trying again works", async ({ browser }) => {
    const { phone, crewId } = await invited(browser, { mine: true });
    const join = phone.getByRole("button", { name: "Join", exact: true });
    await phone.route(/crewInvites\.accept/, (route) => route.fulfill(REFUSED), { times: 1 });
    await join.click();
    await expect(notSaved(phone)).toBeVisible();
    await join.click();
    await expect(phone).toHaveURL(new RegExp(`/crews/${crewId}`));
  });
});
