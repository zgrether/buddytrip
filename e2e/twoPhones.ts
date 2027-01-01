import { expect, type Browser, type Page, type Response } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { resolve } from "path";
import { deleteTestCrew } from "../src/__tests__/helpers/sweepLeakedCrews";

/** Two people signed in on a phone each, in one crew, and a game they both play. The first one runs it. */

export const PHONE = { width: 390, height: 844 };

/** A call to the app's own server, signed in as whoever's page it is. */
export async function call<T = unknown>(page: Page, path: string, input: unknown, read = false): Promise<T> {
  const url = `/api/trpc/${path}`;
  const answer = await (read ? page.request.get(`${url}?input=${encodeURIComponent(JSON.stringify({ json: input }))}`) : page.request.post(url, { data: { json: input } }));
  const body = await answer.json();
  if (!answer.ok()) throw new Error(`${path}: ${body.error?.json?.message}`);
  return body.result.data.json as T;
}

export async function phoneOf(browser: Browser, login: "owner" | "planner"): Promise<Page> {
  const context = await browser.newContext({ viewport: PHONE, storageState: resolve(__dirname, `.auth/${login}.json`) });
  return context.newPage();
}

/** For what no person can do, such as making a score days old. */
export const database = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

/** Someone invited, put straight in: every test shares one login's 60 email checks an hour, and adding someone takes one. */
export async function invited(crewId: string, name: string, email: string): Promise<string> {
  const { data } = await database.from("people").insert({ crew_id: crewId, name, state: "former", left_at: new Date().toISOString() }).select("id").single().throwOnError();
  // Nobody can be invited with no email, and these are separate saves.
  await database.from("person_contacts").insert({ person_id: data.id, crew_id: crewId, email }).throwOnError();
  await database.from("people").update({ state: "pending", left_at: null }).eq("id", data.id).throwOnError();
  return data.id;
}

/** What the live app answers, which can email people: these tests run where nothing can be sent. Ends with the page. */
export async function asIfItSends(page: Page) {
  await page.route(/\/api\/trpc\/[^?]*(people\.(checkEmail|add|inviteBack|review|correctEmail)|gameCrew\.checkEmail)/, async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: (await answer.text()).replaceAll('"sends":false', '"sends":true').replaceAll('"invite":null', '"invite":"queued"') });
  });
}

export interface TwoPhones {
  ann: Page;
  bob: Page;
  crewId: string;
  /** Their places in the crew. */
  people: { ann: string; bob: string };
}
export async function twoPhones(browser: Browser): Promise<TwoPhones> {
  const [ann, bob] = [await phoneOf(browser, "owner"), await phoneOf(browser, "planner")];
  const { id: crewId } = await call<{ id: string }>(ann, "crews.create", { name: `Two phones ${Date.now()}` });
  const mine = await call<{ id: string; myPersonId: string }[]>(ann, "crews.mine", null, true);
  const annId = mine.find((c) => c.id === crewId)!.myPersonId;
  const bobId = await invited(crewId, "Bob", "test-planner@buddytrip.app");
  const { token } = await call<{ token: string }>(ann, "crewInvites.forPerson", { personId: bobId });
  await call(bob, "crewInvites.accept", { token });
  await call(ann, "people.rename", { personId: annId, name: "Ann" });
  return { ann, bob, crewId, people: { ann: annId, bob: bobId } };
}

/** Home shows 20 games at most, so what one test leaves behind can hide another's. */
export async function putAway({ ann, bob, crewId }: TwoPhones) {
  await ann.context().close();
  await bob.context().close();
  await deleteTestCrew(database, crewId);
}

/** A score sheet for both of them, ready to score. */
export async function newGame({ ann, crewId, people }: TwoPhones, name = "Two phones") {
  const gameId = crypto.randomUUID();
  const seats = { ann: crypto.randomUUID(), bob: crypto.randomUUID() };
  const players = [{ id: seats.ann, personId: people.ann, seat: 0 }, { id: seats.bob, personId: people.bob, seat: 1 }];
  await call(ann, "play.start", { gameId, crewId, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { name, players } });
  return { gameId, seats };
}

export const cell = (page: Page, name: string, round: number) => page.getByRole("gridcell", { name: new RegExp(`^${name}, Round ${round}:`) });
export const total = (page: Page, name: string) => page.getByRole("gridcell", { name: new RegExp(`^${name}: `) });
export async function press(page: Page, ...keys: string[]) {
  for (const key of keys) await page.getByLabel("Keypad").getByRole("button", { name: key, exact: true }).click();
}

/** One score, as someone enters it. */
export async function score(page: Page, name: string, round: number, value: string) {
  await cell(page, name, round).click();
  await press(page, ...value, "Next");
}

/** What this page asks the server for from now on, by procedure, and what its live connection is told. */
export function traffic(page: Page) {
  const asked: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/trpc/")) asked.push(...path.slice("/api/trpc/".length).split(","));
  });
  return asked;
}

/** Open the game and wait until it's listening and has caught up: a read when it opens, and one after joining. */
export async function openLive(page: Page, gameId: string) {
  let reads = 0;
  const count = (r: Response) => void (r.url().includes("play.get") && reads++);
  page.on("response", count);
  await page.goto(`/game/${gameId}`);
  await expect(page.getByRole("grid", { name: "Scores" })).toBeVisible();
  await expect.poll(() => reads, { timeout: 15_000 }).toBe(2);
  page.off("response", count);
}
