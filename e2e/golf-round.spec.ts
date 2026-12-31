import { expect, test, type Page } from "@playwright/test";
import type { PlayedGame } from "../src/lib/playedGame";
import { FINISHED_WORD, GOLF_WORD } from "../src/lib/vocabulary";
import { call, database, PHONE, press, putAway, twoPhones, type TwoPhones } from "./twoPhones";

/** A round of golf (GAME_LOOP.md section 5a): each format from the + to its result, on a phone. */
test.use({ viewport: PHONE });

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
/** The one at the bottom: the strip's arrow has the same name. */
const nextHole = (page: Page) => page.getByRole("button", { name: GOLF_WORD.nextHole, exact: true }).last();
/** Who won a hole or its skin: a row that is pressed or not. */
const row = (page: Page, name: string) => page.locator("button[aria-pressed]", { hasText: name });

async function toGolf(page: Page, format: string) {
  await page.goto("/");
  await button(page, "Keep score").or(page.getByRole("link", { name: "Keep score" })).first().click();
  await page.getByRole("button", { name: /^Golf/ }).click();
  await page.getByRole("radio", { name: new RegExp(`^${format}`) }).click();
}
async function add(page: Page, ...names: string[]) {
  for (const name of names) {
    await button(page, "Add").click();
    const dialog = page.getByRole("dialog", { name: "Add a name" });
    await dialog.getByRole("textbox").fill(name);
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
  }
}

test("skins: ties carry over, the last hole brings Finish round, and it can be played again", async ({ page }) => {
  await toGolf(page, "Skins");
  await page.getByRole("radio", { name: /^9/ }).click();
  await button(page, "Next").click();
  await expect(button(page, "Start the round"), "skins takes two").toBeDisabled();
  await add(page, "Lou");
  await button(page, "Start the round").click();

  await expect(page.getByText("Hole 1 is worth 1 skin")).toBeVisible();
  const url = page.url();
  for (const winner of ["Lou", "Tied", "Tied"]) {
    await row(page, winner).click();
    await nextHole(page).click();
  }
  await expect(page.getByText("Hole 4 is worth 3 skins")).toBeVisible();
  await expect(page.getByText("Holes 2 and 3 were tied, so their skins carried over.")).toBeVisible();

  // Tapped again, it's cleared, and stays so.
  await row(page, "Lou").click();
  await expect(row(page, "Lou")).toContainText("4 skins");
  await row(page, "Lou").click();
  await expect(nextHole(page), "nobody has it, so only the arrow is left").toHaveAccessibleName(GOLF_WORD.nextHole);
  await expect(row(page, "Lou")).toHaveAttribute("aria-pressed", "false");

  for (let hole = 4; hole <= 9; hole++) {
    await row(page, hole === 9 ? "Tied" : "Lou").click();
    if (hole < 9) await nextHole(page).click();
  }
  await expect(page.getByText("Nobody wins its 1 skin.")).toBeVisible();
  // At once: the last hole is still on this phone, and has to be in the result.
  await button(page, "Finish round").click();
  await expect(page.getByRole("heading", { name: "Lou won" })).toBeVisible();
  await expect(page.getByText("Hole 9 was tied, so nobody won its 1 skin.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Lou" })).toContainText("8");

  await button(page, "Play again").click();
  await expect(page).not.toHaveURL(url);
  await expect(page.getByText("Hole 1 is worth 1 skin")).toBeVisible();
});

test("Settings finishes a round only after asking, and Add a player stops at the last seat (P2-22)", async ({ page }) => {
  await toGolf(page, "Skins");
  await page.getByRole("radio", { name: /^9/ }).click();
  await button(page, "Next").click();
  await add(page, "Lou");
  await button(page, "Start the round").click();
  await expect(page.getByText("Hole 1 is worth 1 skin")).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();

  await button(page, "+ Add a player").click();
  const sheet = page.getByRole("dialog", { name: "Add a player" });
  for (const name of ["Kate", "Steve"]) {
    await button(page, "Add").first().click();
    await page.getByRole("dialog", { name: "Add a name" }).getByRole("textbox").fill(name);
    await page.keyboard.press("Enter");
  }
  await expect(sheet.getByRole("button", { name: "Add 2 players" })).toBeVisible();
  await expect(button(page, "Add"), "four is a full group").toHaveCount(0);
  await expect(sheet.getByRole("textbox")).toHaveCount(0);
  await sheet.getByRole("button", { name: "Add 2 players" }).click();
  await expect(sheet).toHaveCount(0);

  await page.getByRole("link", { name: "Back" }).click();
  await row(page, "Kate").click();
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^Finish round/ }).click();
  const ask = page.getByRole("dialog");
  await expect(ask).not.toContainText("on its own");
  await ask.getByRole("button", { name: "Keep playing" }).click();
  await expect(ask).toHaveCount(0);
  await page.getByRole("button", { name: /^Finish round/ }).click();
  await ask.getByRole("button", { name: "Finish round", exact: true }).click();
  await expect(page).toHaveURL(/\/game\/[^/]+$/);
  await expect(button(page, "Correct scores")).toBeVisible();
});

test("stroke play from hole 10, and a refresh of the course picker doesn't cost a page load (#1816)", async ({ page }) => {
  await toGolf(page, "Stroke play");
  await page.getByRole("button", { name: /^Pick a course/ }).click();
  await expect(page).toHaveURL(/course/);
  await page.reload();
  await expect(page.getByPlaceholder(/^Search/)).toBeVisible();
  // A slow read of the page behind, so the step after it always comes first.
  await page.route((url) => url.searchParams.has("_rsc"), async (route) => {
    await new Promise((done) => setTimeout(done, 300));
    await route.continue().catch(() => {});
  });
  let loads = 0;
  page.on("request", (r) => void (r.isNavigationRequest() && loads++));
  await page.keyboard.press("Escape");
  await button(page, "Next").click();
  await expect(button(page, "Start the round")).toBeVisible();
  await page.waitForTimeout(2_000);
  expect(loads).toBe(0);

  await add(page, "Lou");
  await button(page, "Start the round").click();
  await button(page, GOLF_WORD.startOnTen).click();
  await expect(page.getByText("Hole 10", { exact: true })).toBeVisible();
  await press(page, "4");
  await expect(button(page, GOLF_WORD.startOnTen)).toHaveCount(0);
  await press(page, "Next", "5", "Next hole");
  await expect(page.getByText("Hole 11", { exact: true })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Golf.* 4 \u00b7 Lou 5 \u00b7 thru 1/ }).first()).toBeVisible();
});

test("stroke play typed at a steady pace: every score lands on its own player (P2-21)", async ({ page }) => {
  await toGolf(page, "Stroke play");
  await page.getByRole("radio", { name: /^9/ }).click();
  await button(page, "Next").click();
  await add(page, "Lou", "Mia", "Ned");
  await button(page, "Start the round").click();
  await expect(page.getByText("Hole 1", { exact: true })).toBeVisible();

  // The keypad that takes taps, not the one drawn while the game is read.
  await expect(page.locator("[role=group]:not([inert])", { has: button(page, "Next") }).last()).toBeVisible();

  // By where the keys are, never waiting for the screen, as a thumb does. A keypad that left would lose the next number.
  const middle = async (name: string) => {
    const box = (await button(page, name).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  const digits = new Map<number, readonly [number, number]>();
  for (let d = 2; d <= 8; d++) digits.set(d, await middle(String(d)));
  const next = await middle("Next");
  const score = (hole: number, player: number) => 2 + ((hole * 3 + player * 2) % 7);
  const HOLES = 8;
  for (let hole = 1; hole <= HOLES; hole++) {
    for (let player = 0; player < 4; player++) {
      for (const at of [digits.get(score(hole, player))!, next]) {
        await page.mouse.click(...at);
        await page.waitForTimeout(120);
      }
    }
  }
  await expect(page.getByText("Hole 9", { exact: true })).toBeVisible();

  const people = page.getByRole("button", { name: /, Hole 9: empty$/ });
  await expect(people).toHaveCount(4);
  const names = (await people.evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")!))).map((label) => label.split(",")[0]);
  const onHole = async (hole: number) => {
    for (const [player, name] of names.entries()) await expect(button(page, `${name}, Hole ${hole}: ${score(hole, player)}`)).toBeVisible();
  };
  for (let hole = HOLES; hole >= 1; hole--) {
    await button(page, GOLF_WORD.lastHole).click();
    await onHole(hole);
  }

  // Fixing an old score goes back to the hole in play, and the last one of all brings Finish round.
  await button(page, `${names[1]}, Hole 1: ${score(1, 1)}`).click();
  await press(page, "9", "Next");
  await expect(people).toHaveCount(4);
  await press(page, "4", "Next", "4", "Next", "4", "Next", "4", "Next");
  await expect(button(page, "Finish round")).toBeVisible();

  const { players, scores } = await call<PlayedGame>(page, "play.get", { gameId: page.url().split("/game/")[1].split(/[?#]/)[0] }, true);
  const saved = (name: string, hole: number) => scores.find((s) => s.label === String(hole) && s.unitId === players.find((p) => p.name === name)!.id)?.value;
  for (let hole = 1; hole <= HOLES; hole++) {
    expect(names.map((name) => saved(name, hole)), `hole ${hole}, as saved`).toEqual(names.map((_, player) => (hole === 1 && player === 1 ? 9 : score(hole, player))));
  }
});

for (const format of ["stroke play", "a match played by scores"]) {
  test(`${format}: Next leaves the hole only once its last box has a number (P2-21)`, async ({ page }) => {
    await page.goto("/");
    const match = format !== "stroke play";
    const names = match ? ["Ann", "Bob"] : ["Ann", "Bob", "Cat"];
    const groups = match ? names.map(() => ({ id: crypto.randomUUID() })) : [];
    const players = names.map((name, seat) => ({ id: crypto.randomUUID(), name, seat, ...(match && { groupId: groups[seat].id }) }));
    const gameId = crypto.randomUUID();
    await call(page, "play.start", {
      gameId, crewId: null, gameTypeId: match ? "gtt_match_play" : "gtt_stroke_play",
      setup: {
        entryMode: "score", scorecardSchema: { units: { count: 9, labels: Array.from({ length: 9 }, (_, i) => String(i + 1)) } }, players,
        ...(match && { groups, matches: [{ id: crypto.randomUUID(), number: 1, aGroupId: groups[0].id, bGroupId: groups[1].id }] }),
      },
    });
    await page.goto(`/game/${gameId}`);
    const key = (name: string) => page.getByLabel("Keypad").getByRole("button", { name, exact: true });
    const at = async (hole: number, name: string) => expect(page.getByText(new RegExp(`^Hole ${hole}:\\s*${name}$`))).toBeVisible();
    const last = names.at(-1)!;

    // A double tap on the player before the last one, and one more.
    for (const name of names.slice(0, -1)) {
      await at(1, name);
      await key("4").click();
      if (name === names.at(-2)) await key("Next").dblclick();
      else await key("Next").click();
    }
    await at(1, last);
    await expect(key("Next hole")).toHaveCount(0);
    await key("Next").click();
    await at(1, last);

    // The number turns the key, and clearing it turns it back.
    await key("6").click();
    await expect(key("Next hole")).toBeVisible();
    await key("Delete").click();
    await expect(key("Next hole")).toHaveCount(0);
    await key("Next").click();
    await at(1, last);
    await key("5").click();
    await key("Next hole").click();
    await at(2, names[0]);

    // Skipped, the first one is gone to before the hole is left.
    await key("Next").click();
    for (const name of names.slice(1)) {
      await at(2, name);
      await key("3").click();
      await expect(key("Next hole")).toHaveCount(0);
      await key("Next").click();
    }
    await at(2, names[0]);
    await expect(key("Next hole")).toHaveCount(0);

    // The arrow leaves with the box empty.
    await page.getByRole("button", { name: GOLF_WORD.nextHole, exact: true }).click();
    await at(3, names[0]);
  });
}

for (const format of ["stroke play", "a match played by scores"]) {
  test(`${format}: fixing scores goes on to the next player, and Settings says what's locked (P2-24)`, async ({ page }) => {
    await page.goto("/");
    const match = format !== "stroke play";
    const names = match ? ["Ann", "Bob"] : ["Ann", "Bob", "Cat", "Dee"];
    const groups = match ? names.map(() => ({ id: crypto.randomUUID() })) : [];
    const players = names.map((name, seat) => ({ id: crypto.randomUUID(), name, seat, ...(match && { groupId: groups[seat].id }) }));
    const gameId = crypto.randomUUID();
    const HOLES = 18;
    await call(page, "play.start", {
      gameId, crewId: null, gameTypeId: match ? "gtt_match_play" : "gtt_stroke_play",
      setup: {
        entryMode: "score", scorecardSchema: { units: { count: HOLES, labels: Array.from({ length: HOLES }, (_, i) => String(i + 1)) } }, players,
        ...(match && { groups, matches: [{ id: crypto.randomUUID(), number: 1, aGroupId: groups[0].id, bGroupId: groups[1].id }] }),
      },
    });
    // Every hole is halved, so the match goes the distance.
    const fill = (from: number, to: number) => Promise.all(Array.from({ length: to - from + 1 }, (_, i) => from + i).flatMap((hole) => players.map((p, i) =>
      call(page, "play.setScore", { gameId, ...(match ? { groupId: groups[i].id } : { playerId: p.id }), label: String(hole), value: 4, enteredAt: new Date().toISOString() }))));
    const key = (name: string) => page.getByLabel("Keypad").getByRole("button", { name, exact: true });
    const at = (hole: number, name: string) => expect(page.getByText(new RegExp(`^Hole ${hole}:\\s*${name}$`))).toBeVisible();
    const fromCard = async (hole: number, name: string) => {
      await page.getByRole("button", { name: GOLF_WORD.scorecard }).click();
      await page.getByRole("dialog").getByRole("button", { name: new RegExp(`^${name}, Hole ${hole}:`) }).click();
    };
    const box = (hole: number, name: string) => page.getByRole("button", { name: new RegExp(`^${name}, Hole ${hole}:`) });
    const last = names.at(-1)!;

    // Still being played: back to the hole in play.
    await fill(1, 15);
    await page.goto(`/game/${gameId}`);
    await at(16, "Ann");
    await fromCard(14, "Bob");
    await at(14, "Bob");
    await key("5").click();
    await key("Next").or(key("Next hole")).click();
    await at(16, "Ann");

    // All in: through the rest of the hole, and then Finish round is back.
    await fill(16, HOLES);
    await page.reload();
    await expect(button(page, "Finish round")).toBeVisible();
    for (const from of ["Ann", "Bob"]) {
      await (from === "Ann" ? fromCard(14, from) : box(14, from).click());
      for (const name of names.slice(names.indexOf(from))) {
        await at(14, name);
        await expect(key("Next hole")).toHaveCount(0);
        await key("4").click();
        await key("Next").click();
      }
      await expect(page.getByRole("heading", { name: "That\u2019s 18" })).toBeVisible();
      await expect(page.getByLabel("Keypad")).toHaveCount(0);
    }

    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByText("Locked while there are scores. Reset scores to change.")).toBeVisible();
    for (const row of [/^No course.*locked$/, /^Format.*locked$/]) await expect(page.getByRole("button", { name: row })).toBeDisabled();
    await page.getByRole("link", { name: "Back" }).click();

    // A correction: on through the holes, with Save in view on a short phone.
    await button(page, "Finish round").click();
    await button(page, "Correct scores").click();
    await page.setViewportSize({ width: 390, height: 667 });
    const save = button(page, "Save scoring changes");
    const inView = async (hole: number, name: string) => {
      await at(hole, name);
      for (const part of [save, button(page, FINISHED_WORD.cancel), box(hole, name), key("0").or(key("10+"))]) await expect(part).toBeInViewport({ ratio: 1 });
    };
    await fromCard(14, "Ann");
    for (let hole = 14; hole <= HOLES; hole++) {
      for (const name of names) {
        await inView(hole, name);
        await key("5").click();
        await key(name === last && hole < HOLES ? "Next hole" : "Next").click();
      }
    }
    await expect(page.getByLabel("Keypad")).toHaveCount(0);
    await box(18, "Bob").click();
    await inView(18, "Bob");
    await key("Next").click();
    if (match) await expect(page.getByLabel("Keypad")).toHaveCount(0);
    else await inView(18, "Cat");
    await expect(save).toBeInViewport({ ratio: 1 });

    // Cancel, straight after a tap that hasn't been sent: it's a change, so it asks, and undoing puts the old one back.
    await box(18, "Bob").click();
    await key("9").click();
    await expect(box(18, "Bob")).toHaveAccessibleName(/: 9$/);
    await button(page, FINISHED_WORD.cancel).click();
    const question = page.getByRole("group", { name: FINISHED_WORD.undoAsk });
    await expect(question).toBeInViewport({ ratio: 1 });
    await expect(page.getByLabel("Keypad")).toHaveCount(0);
    await expect(save).toHaveCount(0);
    await button(page, FINISHED_WORD.undo).click();
    await button(page, "Correct scores").click();
    await fromCard(18, "Bob");
    await expect(box(18, "Bob")).toHaveAccessibleName(/: 4$/);
    await button(page, FINISHED_WORD.cancel).click();
    await expect(button(page, "Correct scores")).toBeVisible();
    await expect(question).toHaveCount(0);
  });
}

test("Enter presses the button it's on, and after a tap on a box or a key it still means Next (#1860)", async ({ page }) => {
  await page.goto("/");
  const gameId = crypto.randomUUID();
  const labels = Array.from({ length: 9 }, (_, i) => String(i + 1));
  const players = ["Ann", "Bob"].map((name, seat) => ({ id: crypto.randomUUID(), name, seat }));
  await call(page, "play.start", { gameId, crewId: null, gameTypeId: "gtt_stroke_play", setup: { name: "Round", scorecardSchema: { units: { count: 9, labels } }, players } });
  await page.goto(`/game/${gameId}`);
  const box = (name: string, hole: number) => page.getByRole("button", { name: new RegExp(`^${name}, Hole ${hole}:`) });
  await box("Ann", 1).click();
  await page.keyboard.press("Enter");
  await expect(box("Bob", 1), "after a box").toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Keypad").getByRole("button", { name: "5", exact: true }).click();
  await page.keyboard.press("Enter");
  await expect(box("Ann", 1), "after a key").toHaveAttribute("aria-pressed", "true");
  await expect(box("Bob", 1)).toHaveAccessibleName("Bob, Hole 1: 5");
  await page.getByRole("button", { name: GOLF_WORD.nextHole, exact: true }).first().focus();
  await page.keyboard.press("Enter");
  await expect(box("Ann", 2), "the strip's arrow").toBeVisible();
});

test("skins with scores: who can't join or leave is shown locked, and a player with nothing to change doesn't open (P2-24)", async ({ page }) => {
  await page.goto("/");
  const settings = async (names: string[], scored: boolean) => {
    const [gameId, groupId] = [crypto.randomUUID(), crypto.randomUUID()];
    const players = names.map((name, seat) => ({ id: crypto.randomUUID(), name, seat, groupId, isMe: seat === 0 }));
    await call(page, "play.start", {
      gameId, crewId: null, gameTypeId: "gtt_skins",
      setup: { entryMode: "outcome", scorecardSchema: { units: { count: 9, labels: Array.from({ length: 9 }, (_, i) => String(i + 1)) } }, players, groups: [{ id: groupId }] },
    });
    if (scored) await call(page, "play.setSkin", { gameId, groupId, hole: 1, result: "won", winnerId: players[0].id, enteredAt: new Date().toISOString() });
    await page.goto(`/game/${gameId}/settings`);
    await expect(button(page, "Lou")).toBeVisible();
  };
  /** The signed-in person goes by the name on their account. */
  const me = async () => (await page.getByRole("button", { name: /^Move / }).first().getAttribute("aria-label"))!.replace("Move ", "");
  const why = page.getByText("Locked while there are scores. Reset scores to change.");

  await settings(["Ann", "Lou", "Kate"], true);
  await expect(button(page, "Add a player locked")).toBeDisabled();
  await expect(why, "golf's own, and the players'").toHaveCount(2);
  await button(page, await me()).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Remove from game locked" })).toBeDisabled();
  await expect(page.getByRole("dialog").getByText("Locked while there are scores.")).toBeVisible();

  await settings(["Ann", "Lou"], true);
  await expect(button(page, await me()), "two is the fewest, and the name is their own").toHaveCount(0);
  await expect(page.getByText(await me(), { exact: true })).toBeVisible();

  await settings(["Ann", "Lou", "Kate"], false);
  await expect(button(page, "+ Add a player")).toBeEnabled();
  await expect(why).toHaveCount(0);
});

test.describe("on two phones", () => {
  let phones: TwoPhones;
  test.beforeEach(async ({ browser }) => {
    phones = await twoPhones(browser);
  });
  test.afterEach(() => putAway(phones));

  test("a match: each sees how it stands, it's won early, and the result can be put right", async () => {
    const { ann, bob, crewId, people } = phones;
    const [gameId, a, b, matchId] = Array.from({ length: 4 }, () => crypto.randomUUID());
    const labels = Array.from({ length: 9 }, (_, i) => String(i + 1));
    await call(ann, "play.start", {
      gameId, crewId, gameTypeId: "gtt_match_play",
      setup: {
        name: "Match", entryMode: "outcome", scorecardSchema: { units: { count: 9, labels } },
        players: [{ id: a, personId: people.ann, seat: 0 }, { id: b, personId: people.bob, seat: 1 }],
        matches: [{ id: matchId, number: 1, aPlayerId: a, bPlayerId: b }],
      },
    });
    const card = (page: Page) => page.getByTestId("match-card");
    await Promise.all([ann, bob].map((p) => p.goto(`/game/${gameId}`)));
    await expect(card(bob)).toContainText("Not started");

    await row(ann, "Ann").click();
    await nextHole(ann).click();
    await expect(card(bob)).toContainText("1 up");
    await expect(row(bob, "Ann"), "Bob is still on hole 1").toHaveAttribute("aria-pressed", "true");
    for (let hole = 2; hole <= 5; hole++) {
      await row(ann, "Ann").click();
      if (hole < 5) await nextHole(ann).click();
    }
    await expect(card(ann)).toContainText("Won");
    await expect(ann.getByRole("heading", { name: "That\u2019s the match" })).toBeVisible();
    await expect(button(bob, "Finish round"), "Bob doesn't run it").toHaveCount(0);

    // Asked to, days later, the button on that card asks first (Zach, 29 Dec). The round's own doesn't.
    const old = new Date(Date.now() - 4 * 86_400_000).toISOString();
    await expect.poll(async () => (await database.from("match_hole_outcomes").update({ submitted_at: old, entered_at: old }).eq("game_id", gameId).select("id")).data?.length).toBe(5);
    await call(bob, "play.askToFinish", { gameId });
    await ann.locator("section", { hasText: "Bob wants you to finish the game" }).getByRole("button", { name: "Finish round" }).click();
    const ask = ann.getByRole("dialog");
    await expect(ask.getByRole("button", { name: "Finish round" })).toBeEnabled();
    await ask.getByRole("button", { name: "Keep playing" }).click();
    await expect(ask).toHaveCount(0);
    await button(ann, "Finish round").last().click();
    await expect(ann.getByRole("heading", { name: "Ann won" })).toBeVisible();
    await expect(bob.getByRole("heading", { name: "Ann won" })).toBeVisible();
    await expect(card(ann)).toContainText("thru 5");

    await button(ann, "Correct scores").click();
    await expect(ann.getByText("Scoring changes permitted")).toBeVisible();
    await row(ann, "Halved").click();
    // Undecided again, four up with four to play, and saved like that.
    await expect(card(ann)).toContainText("4 up");
    await button(ann, "Save scoring changes").click();
    await expect(ann.getByRole("heading", { name: "Ann won" })).toBeVisible();
    await expect(card(ann)).toContainText("4 up");
  });
});
