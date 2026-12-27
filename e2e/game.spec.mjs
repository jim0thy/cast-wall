// Plays the game the way a player does, on the real wall for the day.
import { test, expect, open, share, expectFits } from "./helpers.mjs";
import { WALLS } from "../src/walls.js";
import { PREVIEWS } from "../src/previews.js";
import { FILMS } from "../src/answers.js";
import { dayNumber, dateOfPuzzle } from "../src/core.js";

const DAY = "2026-12-28";
const NOON = `${DAY}T12:00:00Z`;
const n = dayNumber(DAY);
const wall = WALLS.find((w) => w.n === n);
const cast = (g) => wall.groups[g].cast.map((a) => a[1]);
const title = (g) => FILMS.find((f) => f.tmdb === wall.groups[g].tmdb).title;
const COLOURS = ["🟨", "🟧", "🟩", "🟪"];

const start = (page) => page.getByRole("button", { name: "Start the clock" }).click();
const pick = async (page, names) => {
  for (const name of names) await page.locator("#wall .tile").getByText(name, { exact: true }).click();
};
const toast = (page) => page.locator("#toast");
const rows = (page) => page.locator("#wall .row-solved");
const solve = async (page, order = [0, 1, 2]) => {
  for (const [i, g] of order.entries()) {
    await pick(page, cast(g));
    await expect(rows(page)).toHaveCount(i === 2 ? 4 : i + 1);
  }
};
// Film i of the wall's groups is card i once every row is found in order.
const name = async (page, text) => {
  const card = page.locator("#name-cards form").first();
  await card.locator("input").fill(text);
  await card.getByRole("button", { name: "Guess" }).click();
};
const pass = (page) => page.locator("#name-cards form").first().getByRole("button", { name: "Pass" }).click();

test("a perfect wall: four casts, four films and the bonus", async ({ page }) => {
  await open(page, NOON);
  await expect(page.locator("#puzzle-label")).toHaveText(`#${n}`);
  await start(page);
  await expect(page.locator("#wall .tile")).toHaveCount(16);
  await expectFits(page);
  await solve(page);
  await expect(toast(page)).toHaveText("Wall complete!");
  await page.getByRole("button", { name: "Name the films" }).click();
  await expectFits(page);
  for (let g = 0; g < 4; g++) {
    await name(page, title(g));
    await expect(page.locator("#name-cards .verdict").nth(g)).toHaveText("✓ Correct");
  }
  await page.getByRole("button", { name: "See your score" }).click();
  await expect(page.locator("#score")).toHaveText("10");
  await expect(page.locator("#stat-bonus")).toHaveText("+2");
  await expect(page.locator("#result-list .title")).toHaveText([0, 1, 2, 3].map(title));
  await expectFits(page);
  const lines = (await share(page)).split("\n");
  expect(lines.slice(0, 5)).toEqual([`Cast Wall #${n}  10/10`, ...COLOURS.map((c) => `${c.repeat(4)} 🎬`)]);
  expect(lines.at(-1)).toMatch(/\/cast-wall\/$/);
});

test("each film keeps its colour whatever order the casts are found in", async ({ page }) => {
  await open(page, NOON);
  await start(page);
  await solve(page, [3, 1, 0]);
  for (const [i, g] of [3, 1, 0, 2].entries()) await expect(rows(page).nth(i)).toHaveClass(new RegExp(`\\bc${g}\\b`));
});

test("wrong guesses are free for two rows, then three strikes end the wall", async ({ page }) => {
  await open(page, NOON);
  await start(page);
  const wrong = async (names, message) => {
    await pick(page, names);
    await expect(toast(page)).toHaveText(message);
    await expect(page.locator("#wall .tile.selected")).toHaveCount(0);
  };
  const [a, b, c, d] = [0, 1, 2, 3].map(cast);
  await wrong([a[0], a[1], a[2], b[0]], "One away…");
  await wrong([a[0], a[1], b[0], b[1]], "Not a cast. (Free guess)");
  await wrong([a[0], a[1], b[0], b[1]], "You've already tried those four.");
  await expect(page.locator("#strikes")).toHaveText("Free guesses until 2 rows are done");
  await pick(page, a);
  await expect(rows(page)).toHaveCount(1);
  await pick(page, b);
  await expect(rows(page)).toHaveCount(2);
  await wrong([c[0], c[1], d[0], d[1]], "Not a cast.");
  await expect(page.locator("#strikes")).toHaveAttribute("aria-label", "1 of 3 strikes used");
  await wrong([c[0], c[2], d[0], d[1]], "Not a cast.");
  await pick(page, [c[0], c[3], d[0], d[1]]);
  await expect(toast(page)).toHaveText("Three strikes. Here's how the wall fits.");
  await expect(page.locator("#wall .row-solved.revealed")).toHaveCount(2);
  await page.getByRole("button", { name: "Name the films" }).click();
  for (let i = 0; i < 4; i++) await pass(page);
  await page.getByRole("button", { name: "See your score" }).click();
  await expect(page.locator("#score")).toHaveText("2");
  expect((await share(page)).split("\n").slice(1, 6)).toEqual([
    "🟨🟨🟨🟨 ❌", "🟧🟧🟧🟧 ❌", "⬛⬛⬛⬛ ❌", "⬛⬛⬛⬛ ❌", expect.stringMatching(/^❎❎ ✖✖✖ ⏱ /),
  ]);
});

test("the wall ends when the clock runs out, even after a refresh", async ({ page }) => {
  await open(page, NOON);
  await start(page);
  await pick(page, cast(0));
  await expect(rows(page)).toHaveCount(1);
  await page.clock.fastForward(60_000);
  await page.reload(); // no extra time for refreshing
  await expect(page.locator("#clock")).toHaveText(/^01:2\d$/);
  await expect(rows(page)).toHaveCount(1);
  await page.clock.fastForward(95_000);
  await expect(toast(page)).toHaveText("Time's up. Here's how the wall fits.");
  await expect(rows(page)).toHaveCount(4);
  await expect(page.locator("#clock")).toHaveText("00:00");
});

test("tiles can be put back, cleared and shuffled", async ({ page }) => {
  await open(page, NOON);
  await start(page);
  const selected = page.locator("#wall .tile.selected");
  await pick(page, [cast(0)[0], cast(1)[0]]);
  await expect(selected).toHaveCount(2);
  await pick(page, [cast(0)[0]]);
  await expect(selected).toHaveCount(1);
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(selected).toHaveCount(0);
  const before = await page.locator("#wall .tile").allTextContents();
  await page.getByRole("button", { name: "Shuffle" }).click();
  const after = await page.locator("#wall .tile").allTextContents();
  expect(after).not.toEqual(before);
  expect(after.toSorted()).toEqual(before.toSorted());
});

test("suggestions fill in a film, by tap or by keyboard", async ({ page, isMobile }) => {
  await open(page, NOON);
  await start(page);
  await solve(page);
  await page.getByRole("button", { name: "Name the films" }).click();
  const input = page.locator("#name-cards input").first();
  const options = page.locator("#name-cards .suggest").first().getByRole("option");
  await input.pressSequentially("star");
  await expect(options.first()).toBeVisible();
  const suggested = await options.first().locator(".t").textContent();
  if (isMobile) await options.first().tap();
  else { await input.press("ArrowDown"); await input.press("Enter"); }
  await expect(input).toHaveValue(suggested);
  await expect(page.locator("#name-cards .suggest").first()).toBeHidden();
  await expect(page.locator("#name-cards .verdict")).toHaveCount(0); // filled in, not yet guessed
});

test("a finished game stays finished, until the next wall at 9pm", async ({ page }) => {
  await open(page, `${DAY}T20:55:00Z`);
  await start(page);
  await solve(page);
  await page.getByRole("button", { name: "Name the films" }).click();
  await name(page, "zzzz");
  await expect(page.locator("#name-cards .verdict").first()).toHaveText("✗ It was");
  await expect(page.locator("#name-cards .you-said")).toHaveText("You said “zzzz”");
  for (let i = 0; i < 3; i++) await pass(page);
  await page.getByRole("button", { name: "See your score" }).click();
  await page.reload();
  await expect(page.locator("#score")).toHaveText("4");
  await page.clock.fastForward(6 * 60_000);
  await expect(page.locator("#puzzle-label")).toHaveText(`#${n + 1}`);
  await expect(page.locator("#start-btn")).toBeVisible();
});

for (const special of WALLS.filter((w) => w.theme)) {
  test(`the ${special.theme} wall has its own intro`, async ({ page }) => {
    await open(page, `${dateOfPuzzle(special.n)}T12:00:00Z`);
    await expect(page.locator("#puzzle-label")).toHaveText(new RegExp(`^\\S+ #${special.n}$`));
    await expect(page.locator(".festive-badge")).toBeVisible();
    await expect(page.locator("html")).toHaveClass(new RegExp(`festive-${special.theme}`));
    await expectFits(page);
    await start(page);
    await expect(page.locator("#wall .tile")).toHaveCount(16);
  });
}

test("if the walls ever run out, there's a practice one", async ({ page }) => {
  await open(page, "2036-06-01T12:00:00+01:00");
  await expect(page.locator("#puzzle-label")).toHaveText("Preview");
  await expect(page.locator("#preview-note")).toContainText("today's wall isn't ready");
  await start(page);
  const names = await page.locator("#wall .tile").allTextContents();
  expect(PREVIEWS.some((p) => p.groups.flatMap((g) => g.cast.map((a) => a[1])).toSorted().join() === names.toSorted().join())).toBe(true);
});
