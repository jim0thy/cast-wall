import { test } from "node:test";
import assert from "node:assert/strict";
import { dayNumber, dateOfPuzzle, puzzleDateKey, tiles, seriesName } from "../src/core.js";
import { eligibleFilms, buildIndex, findFalseGroup, checkWall, extendWalls, usage, ACTOR_GAP } from "../src/generate.js";
import { billed } from "../scripts/fetch-casts.mjs";
import { serialise, preview } from "../scripts/build-walls.mjs";
import { CASTS } from "../src/casts.js";
import { WALLS } from "../src/walls.js";

// A made-up cast list: film i has actors 1000*i+1 .. 1000*i+6, spread over the decades.
const film = (i, extra = {}) => ({
  tmdb: i,
  title: `Film ${String.fromCharCode(65 + (i % 26))}${Math.floor(i / 26)} Story`,
  year: 1970 + ((i * 7) % 50),
  cast: Array.from({ length: 6 }, (_, k) => [i * 1000 + k + 1, `Actor${i} Name${k}`, 5, null]),
  ...extra,
});
const sample = (n = 120) => Array.from({ length: n }, (_, i) => film(i + 1));

test("puzzle numbers count from the launch date", () => {
  assert.equal(dayNumber("2026-12-14", "2026-12-14"), 1);
  assert.equal(dayNumber("2027-01-01", "2026-12-14"), 19);
  assert.equal(dateOfPuzzle(19, "2026-12-14"), "2027-01-01");
});

test("the puzzle switches at 9pm local time", () => {
  assert.equal(puzzleDateKey(new Date(2026, 11, 14, 20, 59)), "2026-12-14");
  assert.equal(puzzleDateKey(new Date(2026, 11, 14, 21, 0)), "2026-12-15");
});

test("series names match sequels", () => {
  assert.equal(seriesName("Toy Story 4"), seriesName("Toy Story"));
});

test("films with an obscure or repeated top-4 actor aren't used", () => {
  const low = film(1);
  low.cast[3][2] = 0.2;
  const dup = film(2);
  dup.cast[1] = dup.cast[0];
  const short = film(3);
  short.cast = short.cast.slice(0, 3);
  const anime = film(6, { animated: true, lang: "ja" });
  const cartoon = film(7, { animated: true, lang: "en" });
  const pool = eligibleFilms([low, dup, short, film(4), film(5), anime, cartoon], { exclude: [5] });
  assert.deepEqual(pool.map((f) => f.tmdb), [4, 7]);
});

test("a wall with a second right answer is rejected", () => {
  const films = [film(1), film(2), film(3), film(4)];
  films[1].year = 1990;
  // Another film whose top 6 has two actors from film 1 and two from film 2.
  const trap = { tmdb: 99, title: "Trap", year: 2000, cast: [films[0].cast[0], films[0].cast[1], films[1].cast[0], films[1].cast[1], [1, "x", 5], [2, "y", 5]] };
  const index = buildIndex([...films, trap]);
  const groups = films.map((f) => f.cast.slice(0, 4).map((a) => a[0]));
  assert.equal(findFalseGroup(groups, index)?.tmdb, 99);
  assert.match(checkWall(films, index).reason, /second answer: Trap/);
});

test("an actor from another group billed 5th in an answer film is a second answer", () => {
  const films = [film(1), film(2), film(3), film(4)];
  films[0].cast[4] = films[1].cast[2];
  assert.match(checkWall(films, buildIndex(films)).reason, /second answer/);
});

test("walls with shared actors, one series or one decade are rejected", () => {
  const index = buildIndex(sample(10));
  const shared = [film(1), film(2), film(3), film(4)];
  shared[1].cast[0] = shared[0].cast[0];
  assert.equal(checkWall(shared, index).reason, "shared actor");
  assert.equal(checkWall([film(1), film(5, { title: "Film B0 Story 2" }), film(3), film(4)], index).reason, "same series");
  assert.equal(checkWall([film(1), film(5, { collection: 7 }), film(3), film(4, { collection: 7 })], index).reason, "same series");
  assert.equal(checkWall([film(1, { animated: true }), film(2), film(3, { animated: true }), film(4)], index).reason, "two animated films");
  assert.equal(checkWall([film(1), film(51), film(101), film(151)], index).reason, "all one decade");
});

test("red herrings are found", () => {
  const films = [film(1), film(2), film(3), film(4)];
  films[1].cast[0] = [2001, "Actor1 Lookalike", 5];
  const other = { tmdb: 50, title: "Other", year: 2000, cast: [films[2].cast[0], films[3].cast[0], [7, "a", 5]] };
  const res = checkWall(films, buildIndex([...films, other]));
  assert.ok(res.ok);
  const why = res.herrings.map((h) => h.why);
  assert.ok(why.includes("both in Other"));
  assert.ok(why.includes("same first name"));
});

test("walls are built, valid, spaced and stable", () => {
  const casts = sample();
  const index = buildIndex(casts);
  const walls = extendWalls([], casts, 20);
  assert.equal(walls.length, 20);
  const byId = new Map(casts.map((c) => [c.tmdb, c]));
  for (const w of walls) {
    assert.equal(w.order.length, 16);
    assert.deepEqual([...w.order].sort((a, b) => a - b), [...Array(16).keys()]);
    assert.equal(new Set(tiles(w).map((t) => t.id)).size, 16);
    assert.ok(checkWall(w.groups.map((g) => byId.get(g.tmdb)), index).ok);
  }
  // No actor twice within the gap; no film twice at all with this many films.
  const use = usage(walls);
  for (const days of use.actors.values()) for (let i = 1; i < days.length; i++) assert.ok(days[i] - days[i - 1] >= ACTOR_GAP);
  for (const days of use.films.values()) assert.equal(days.length, 1);
  // Same input, same walls; extending keeps what's there.
  assert.deepEqual(extendWalls([], casts, 20), walls);
  assert.deepEqual(extendWalls(walls.slice(0, 10), casts, 20).slice(0, 10), walls.slice(0, 10));
});

test("only upcoming skipped walls are rebuilt", () => {
  const casts = sample();
  const walls = extendWalls([], casts, 10);
  const marked = walls.map((w) => (w.n === 3 || w.n === 8 ? { ...w, skip: true } : w));
  const rebuilt = extendWalls(marked, casts, 10, { firstEditable: 5 });
  assert.deepEqual(rebuilt[2], marked[2]); // already played: left alone
  assert.ok(!rebuilt[7].skip);
  assert.notDeepEqual(rebuilt[7].groups, walls[7].groups);
  assert.deepEqual(rebuilt.filter((_, i) => i !== 2 && i !== 7), walls.filter((_, i) => i !== 2 && i !== 7));
});

test("upcoming walls using a film that's no longer allowed are rebuilt", () => {
  const casts = sample();
  const walls = extendWalls([], casts, 10);
  const played = walls[1].groups[0].tmdb;
  const upcoming = walls[6].groups[0].tmdb;
  const rebuilt = extendWalls(walls, casts, 10, { firstEditable: 5, exclude: [played, upcoming] });
  assert.deepEqual(rebuilt[1], walls[1]); // already played: left alone
  assert.ok(rebuilt[6].groups.every((g) => g.tmdb !== upcoming));
  assert.deepEqual(rebuilt[5], walls[5]);
});

test("the preview and the saved list read back", async () => {
  const casts = sample(60);
  const walls = extendWalls([], casts, 3);
  const md = preview(walls, casts, 1);
  assert.match(md, /## #1 · /);
  assert.equal((md.match(/^\| /gm) ?? []).length, 3 * 5);
  const src = serialise(walls);
  const mod = await import(`data:text/javascript,${encodeURIComponent(src)}`);
  assert.deepEqual(mod.WALLS, walls);
});

test("cast overrides move named actors to the front", () => {
  const cast = [{ name: "A", order: 0 }, { name: "B", order: 1 }, { name: "C", order: 2 }];
  assert.deepEqual(billed(cast, ["C"]).map((c) => c.name), ["C", "A", "B"]);
  assert.throws(() => billed(cast, ["Z"]));
});

test("the shipped walls only use films in the cast list", () => {
  const ids = new Set(CASTS.map((c) => c.tmdb));
  for (const w of WALLS) for (const g of w.groups) assert.ok(ids.has(g.tmdb), `wall ${w.n} uses unknown film ${g.tmdb}`);
});

test("the Christmas Day wall is hand-picked, valid, and kept by later builds", async () => {
  const { WALLS } = await import("../src/walls.js");
  const { CASTS } = await import("../src/casts.js");
  const { extendWalls, checkWall, buildIndex } = await import("../src/generate.js");
  const { dayNumber } = await import("../src/core.js");
  const n = dayNumber("2026-12-25");
  const xmas = WALLS.find((w) => w.n === n);
  assert.equal(xmas.theme, "christmas");
  const by = new Map(CASTS.map((c) => [c.tmdb, c]));
  assert.ok(checkWall(xmas.groups.map((g) => by.get(g.tmdb)), buildIndex(CASTS)).ok);
  const rebuilt = extendWalls(WALLS.map((w) => (w.n === n ? { ...w, skip: true } : w)), CASTS, WALLS.length, { firstEditable: 1 });
  assert.deepEqual(rebuilt.find((w) => w.n === n).groups, xmas.groups);
});

test("the New Year wall (1 Jan 2027) is hand-picked and valid", async () => {
  const { WALLS } = await import("../src/walls.js");
  const { CASTS } = await import("../src/casts.js");
  const { checkWall, buildIndex } = await import("../src/generate.js");
  const { dayNumber } = await import("../src/core.js");
  const ny = WALLS.find((w) => w.n === dayNumber("2027-01-01"));
  assert.equal(ny.theme, "newyear");
  const by = new Map(CASTS.map((c) => [c.tmdb, c]));
  assert.ok(checkWall(ny.groups.map((g) => by.get(g.tmdb)), buildIndex(CASTS)).ok);
});
