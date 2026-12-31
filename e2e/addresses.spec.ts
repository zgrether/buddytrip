import { expect, test, type Page } from "@playwright/test";
import { deleteTestCrew } from "../src/__tests__/helpers/sweepLeakedCrews";
import { call, database } from "./twoPhones";

/** Every address the app has opens, signed in and signed out, and v1's old ones open Home (Phase 2, Part E). */
/** Home, with the game each run starts on it. */
const HOME = (page: Page) => page.getByRole("link", { name: /Addresses \d+/ }).first();
const FIRST_OPEN = (page: Page) => page.getByRole("link", { name: "Sign up or sign in" });
const SIGN_IN = (page: Page) => page.getByRole("button", { name: "Email me a code" });
const heading = (name: string) => (page: Page) => page.getByRole("heading", { name });
const GAME = "/game/ID";
const NOBODYS = "00000000-0000-4000-8000-000000000000";

/** The address, where it ends up, and what is on the screen there. The # and what follows aren't compared. */
type Row = [address: string, endsAt: string, shows: (page: Page) => ReturnType<Page["getByRole"]>];
const OLD = ["/quick-game", "/quick-game?format=stroke", "/dashboard", "/trips", "/trips/abc", "/trips/new", "/trips/abc/leaderboard", "/trips/abc/games/scorecard?game=1", "/courses/new"];
/** The pages with v1's footer. No screen of the rebuild has it (Zach, 30 Dec). */
const V1_LOOK = ["/invite", "/privacy", "/terms"];
const EITHER: Row[] = [
  ["/invite", "/invite", (page) => page.getByText("This invite link isn't valid")],
  ["/stop", "/stop", heading("This link isn\u2019t complete")],
  ["/auth/reset-password", "/auth/reset-password", (page) => page.getByRole("button", { name: "Save the password" })],
  ["/privacy", "/privacy", heading("Privacy Policy")],
  ["/terms", "/terms", heading("Terms of Service")],
];
const SIGNED_IN: Row[] = [
  ["/", "/", HOME],
  ["/sheet", "/", HOME],
  ["/login", "/", HOME],
  ["/login?next=/you", "/you", (page) => page.getByRole("button", { name: "Sign out" })],
  ["/welcome", "/", HOME],
  ["/auth/callback", "/", HOME],
  [GAME, GAME, (page) => page.getByLabel("Keypad")],
  [`${GAME}/settings`, `${GAME}/settings`, (page) => page.getByRole("button", { name: /^Finish/ })],
  ["/you", "/you", (page) => page.getByRole("button", { name: "Sign out" })],
  ["/you/games", "/you/games", heading("Your games")],
  ["/crews", "/crews", (page) => page.getByRole("button", { name: "+ New crew" })],
  ["/crews/CREW", "/crews/CREW", (page) => page.getByRole("tab", { name: "Current", selected: true })],
  ["/crews/CREW/stats", "/crews/CREW/stats", (page) => page.getByRole("tab", { name: "Stats", selected: true })],
  ["/crews/CREW/history", "/crews/CREW/history", (page) => page.getByRole("tab", { name: "History", selected: true })],
  [`/crews/${NOBODYS}`, `/crews/${NOBODYS}`, heading("You can\u2019t see this crew.")],
  ...EITHER,
  ...OLD.map((address): Row => [address, "/", HOME]),
];
const SIGNED_OUT: Row[] = [
  ["/", "/", FIRST_OPEN],
  ["/sheet", "/", (page) => page.getByRole("button", { name: "Add", exact: true })], // with no sheet kept yet, it asks who's playing
  ["/login", "/login", SIGN_IN],
  ["/welcome", "/login?next=%2Fwelcome", SIGN_IN],
  ["/auth/callback", "/login", SIGN_IN],
  [GAME, `/login?next=${encodeURIComponent(GAME)}`, SIGN_IN],
  ["/you", "/login?next=%2Fyou", SIGN_IN],
  ["/you/games", "/login?next=%2Fyou%2Fgames", SIGN_IN],
  ["/crews", "/login?next=%2Fcrews", SIGN_IN],
  ["/crews/CREW/stats", `/login?next=${encodeURIComponent("/crews/CREW/stats")}`, SIGN_IN],
  ...EITHER,
  ...OLD.map((address): Row => [address, "/", FIRST_OPEN]),
];

async function opens(page: Page, rows: Row[], gameId: string, crewId: string) {
  for (const [address, endsAt, shows] of rows)
    await test.step(address, async () => {
      const real = (at: string) => at.replace("ID", gameId).replace("CREW", crewId);
      const answer = await page.goto(real(address));
      expect(answer?.status()).toBe(200);
      await expect(shows(page)).toBeVisible();
      await expect(page.getByText(/^\u00a9 \d+ BuddyTrip$/), "v1's footer").toHaveCount(V1_LOOK.includes(address) ? 1 : 0);
      const { pathname, search } = new URL(page.url());
      expect(OLD.includes(address) ? pathname : pathname + search).toBe(real(endsAt));
    });
}

test("signed in", async ({ page }) => {
  test.slow();
  const gameId = crypto.randomUUID();
  await page.goto("/");
  await call(page, "play.start", { gameId, crewId: null, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { name: `Addresses ${Date.now()}`, players: [{ id: crypto.randomUUID(), name: "Lou", seat: 0 }] } });
  const { id: crewId } = await call<{ id: string }>(page, "crews.create", { name: "Addresses" });
  await opens(page, SIGNED_IN, gameId, crewId);
  await deleteTestCrew(database, crewId);
});

test.describe(() => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test("signed out", async ({ page }) => {
    test.slow();
    await opens(page, SIGNED_OUT, crypto.randomUUID(), crypto.randomUUID());
  });
  test("an old address answers before anyone is asked to sign in, and isn't kept by the browser", async ({ request }) => {
    for (const address of OLD) {
      const answer = await request.get(address, { maxRedirects: 0 });
      expect([answer.status(), answer.headers().location.split("?")[0]], address).toEqual([307, "/"]);
    }
  });
});
