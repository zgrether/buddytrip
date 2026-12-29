import { expect, test, type Page } from "@playwright/test";
import { deleteTestCrew } from "../src/__tests__/helpers/sweepLeakedCrews";
import { call, database as admin } from "./twoPhones";

const logins: string[] = [];
/** Takes them and their crews away once a file is done. */
export const removeThem = () => test.afterAll(async () => {
  for (const id of logins) {
    const { data } = await admin.from("people").select("crew_id").eq("account_id", id);
    for (const { crew_id } of data ?? []) await deleteTestCrew(admin, crew_id);
    await admin.auth.admin.deleteUser(id);
  }
});
/** Someone new, signed in. */
export async function newPerson(page: Page, name: string): Promise<string> {
  const email = `game-crew-${crypto.randomUUID().slice(0, 8)}@example.com`;
  const password = crypto.randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  logins.push(data.user.id);
  await admin.from("accounts").update({ display_name: name }).eq("id", data.user.id);
  await page.goto("/login");
  await page.getByRole("button", { name: "Use a password" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("link", { name: "You" }).first()).toBeVisible();
  return email;
}
/** A finished sheet of mine, in no crew. Whoever is first wins. */
export async function finished(page: Page, names: string[], name: string | null = null) {
  const gameId = crypto.randomUUID();
  const players = names.map((name, seat) => ({ id: crypto.randomUUID(), name, seat, isMe: name === "Zed" }));
  await call(page, "play.start", { gameId, crewId: null, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { name, players } });
  for (const [i, p] of players.entries()) await call(page, "play.setScore", { gameId, playerId: p.id, label: "1", value: 50 - i, enteredAt: new Date().toISOString() });
  await call(page, "play.finish", { gameId });
  return { gameId, players };
}
