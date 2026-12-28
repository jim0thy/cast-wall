import { test } from "node:test";
import assert from "node:assert/strict";
import {
  tiles, newGame, checkGroup, checkTime, timeLeft, nameFilm, score, shareText, groupOrder,
  titleMatches, matchFilm, suggestFilms, WALL_SECONDS,
} from "../src/core.js";
import { currentVersion, computeVersion } from "../scripts/stamp.mjs";
import { WALLS } from "../src/walls.js";
import { PREVIEWS } from "../src/previews.js";
import { FILMS } from "../src/answers.js";

// A wall whose tiles are laid out group by group, so positions 0-3 are group 0, and so on.
const wall = {
  groups: [0, 1, 2, 3].map((g) => ({ tmdb: 100 + g, cast: [0, 1, 2, 3].map((k) => [g * 10 + k, `Actor ${g}${k}`]) })),
  order: [...Array(16).keys()],
};
const films = [
  ...wall.groups.map((g) => ({ tmdb: g.tmdb, title: `Film Number ${g.tmdb}`, year: 2000, cast: g.cast.map((a) => a[0]) })),
  // A sequel with the same four leads as group 0.
  { tmdb: 200, title: "Film Number 100: The Return", year: 2003, cast: [0, 1, 2, 3, 99] },
];
const group = (g) => [g * 4, g * 4 + 1, g * 4 + 2, g * 4 + 3];
const start = (t = 0) => ({ ...newGame(), startedAt: t });

test("tiles follow the wall's order", () => {
  const w = { ...wall, order: [15, ...[...Array(15).keys()]] };
  assert.equal(tiles(w)[0].name, "Actor 33");
  assert.equal(tiles(w)[0].group, 3);
});

test("finding three casts completes the wall and scores the fourth", () => {
  let g = start();
  for (const gi of [2, 0]) ({ game: g } = checkGroup(wall, g, group(gi), 1000));
  assert.deepEqual(g.found, [2, 0]);
  const r = checkGroup(wall, g, group(3), 42_000);
  assert.equal(r.result, "correct");
  assert.deepEqual(r.game.found, [2, 0, 3, 1]);
  assert.equal(r.game.ended, "solved");
  assert.equal(r.game.wallMs, 42_000);
});

test("wrong guesses are free until two rows are done, then three strikes end the wall", () => {
  let g = start();
  let r = checkGroup(wall, g, [0, 1, 2, 4]);
  assert.equal(r.result, "one-away");
  g = r.game;
  r = checkGroup(wall, g, [0, 1, 4, 5]);
  assert.equal(r.result, "wrong");
  g = r.game;
  assert.equal(g.misses, 2);
  assert.equal(g.strikes, 0);
  assert.equal(checkGroup(wall, g, [5, 4, 1, 0]).result, "repeat"); // same four, any order: no cost
  ({ game: g } = checkGroup(wall, g, group(0)));
  ({ game: g } = checkGroup(wall, g, group(1)));
  for (const bad of [[8, 9, 10, 12], [8, 9, 12, 13], [8, 12, 13, 14]]) ({ game: g } = checkGroup(wall, g, bad, 5000));
  assert.equal(g.strikes, 3);
  assert.equal(g.misses, 2);
  assert.equal(g.ended, "strikes");
  assert.deepEqual(groupOrder(g), [0, 1, 2, 3]);
  assert.equal(checkGroup(wall, g, group(2)).result, "ignored");
});

test("the countdown freezes the wall", () => {
  const g = start(1000);
  assert.equal(timeLeft(g, 1000 + 30_000), (WALL_SECONDS - 30) * 1000);
  assert.equal(checkTime(g, 1000 + 30_000), g);
  const done = checkTime(g, 1000 + WALL_SECONDS * 1000 + 5);
  assert.equal(done.ended, "time");
  assert.equal(done.wallMs, WALL_SECONDS * 1000);
  assert.equal(timeLeft(done, 10 ** 12), 0);
});

test("film titles match loosely but not wrongly", () => {
  const f = (title, alts = []) => ({ title, alts });
  assert.ok(titleMatches("dark knight", f("The Dark Knight")));
  assert.ok(titleMatches("The Dark Night", f("The Dark Knight"))); // one typo
  assert.ok(titleMatches("spiderman far from home", f("Spider-Man: Far From Home")));
  assert.ok(titleMatches("rocky 2", f("Rocky II")));
  assert.ok(!titleMatches("rocky 4", f("Rocky II")));
  assert.ok(!titleMatches("Us", f("Up"))); // short titles must be exact
  assert.ok(titleMatches("philosophers stone", f("Harry Potter and the Sorcerer's Stone", ["Philosopher's Stone"])));
  assert.ok(titleMatches("fast and furious", f("Fast & Furious")));
  assert.ok(!titleMatches("", f("Up")));
});

test("any film with all four actors counts", () => {
  assert.equal(matchFilm("film number 100", wall.groups[0], films).tmdb, 100);
  assert.equal(matchFilm("film number 100 the return", wall.groups[0], films).tmdb, 200);
  assert.equal(matchFilm("film number 101", wall.groups[0], films), null);
  assert.equal(matchFilm("film numbr 100", wall.groups[0], films).tmdb, 100);
  // "Aliens" is one letter from "Alien", but it's a real film, so it isn't a typo.
  const alien = { tmdb: 1, cast: wall.groups[0].cast };
  const set = [{ tmdb: 1, title: "Alien", cast: [0, 1, 2, 3] }, { tmdb: 2, title: "Aliens", cast: [9] }];
  assert.equal(matchFilm("Aliens", alien, set), null);
  assert.equal(matchFilm("Allien", alien, set).tmdb, 1);
});

test("scoring adds the bonus only for a perfect game", () => {
  let g = start();
  for (const gi of [0, 1, 2]) ({ game: g } = checkGroup(wall, g, group(gi), 61_000));
  assert.equal(nameFilm(wall, start(), 0, "x", films).game.films[0], null); // not until the wall ends
  for (const gi of [0, 1, 2]) ({ game: g } = nameFilm(wall, g, gi, `Film Number ${100 + gi}`, films));
  assert.equal(g.finished, false);
  ({ game: g } = nameFilm(wall, g, 3, "Film Number 103", films));
  assert.equal(g.finished, true);
  assert.deepEqual(score(g), { groups: 4, films: 4, bonus: 2, total: 10 });
  const lines = shareText(g, "#3", "https://example.com/").split("\n");
  assert.deepEqual(lines, ["Cast Wall #3  10/10", "🟨🟨🟨🟨 🎬", "🟧🟧🟧🟧 🎬", "🟩🟩🟩🟩 🎬", "🟪🟪🟪🟪 🎬", "⏱ 01:01.0", "https://example.com/"]);
});

test("share text shows misses, strikes and revealed rows", () => {
  let g = start();
  ({ game: g } = checkGroup(wall, g, [0, 1, 4, 5]));
  ({ game: g } = checkGroup(wall, g, group(1)));
  ({ game: g } = checkGroup(wall, g, group(0)));
  for (const bad of [[8, 9, 10, 12], [8, 9, 12, 13], [8, 12, 13, 14]]) ({ game: g } = checkGroup(wall, g, bad, 107_300));
  ({ game: g } = nameFilm(wall, g, 1, "film number 101", films));
  ({ game: g } = nameFilm(wall, g, 0, "nope", films));
  ({ game: g } = nameFilm(wall, g, 2, "film number 102", films));
  ({ game: g } = nameFilm(wall, g, 3, "film number 103", films));
  assert.equal(score(g).total, 5);
  assert.equal(shareText(g, "#12"), "Cast Wall #12  5/10\n🟧🟧🟧🟧 🎬\n🟨🟨🟨🟨 ❌\n⬛⬛⬛⬛ 🎬\n⬛⬛⬛⬛ 🎬\n❎ ✖✖✖ ⏱ 01:47.3");
});

test("a film's share colour is the same whatever order the rows are found in", () => {
  const play = (order) => {
    let g = start();
    for (const gi of order) ({ game: g } = checkGroup(wall, g, group(gi)));
    return shareText(g, "#1").split("\n").slice(1, 5).map((l) => l.slice(0, 2));
  };
  assert.deepEqual(play([0, 1, 2]), ["🟨", "🟧", "🟩", "🟪"]);
  assert.deepEqual(play([3, 1, 0]), ["🟪", "🟧", "🟨", "🟩"]);
});

test("every shipped wall's films can be named and have answers data", () => {
  const ids = new Set(FILMS.map((f) => f.tmdb));
  for (const w of [...WALLS, ...PREVIEWS]) for (const g of w.groups) {
    assert.ok(ids.has(g.tmdb), `wall ${w.n}: film ${g.tmdb} missing from answers.js`);
    const f = FILMS.find((x) => x.tmdb === g.tmdb);
    assert.equal(matchFilm(f.title, g, FILMS)?.tmdb !== undefined, true, `wall ${w.n}: "${f.title}" doesn't match itself`);
  }
});

test("previews don't use any daily wall's films", () => {
  const used = new Set(WALLS.flatMap((w) => w.groups.map((g) => g.tmdb)));
  for (const p of PREVIEWS) for (const g of p.groups) assert.ok(!used.has(g.tmdb));
});

test("the release version is up to date (run `npm run stamp`)", async () => {
  const v = await computeVersion();
  const cur = await currentVersion();
  assert.equal(cur.html, v);
  assert.equal(cur.js, v);
  assert.equal(cur.css, v, "style.css is out of date: run `npm run stamp`");
});

test("autocomplete suggests film titles, best matches first", async () => {
  const list = [
    { tmdb: 1, title: "The Dark Knight", year: 2008 },
    { tmdb: 2, title: "The Dark Knight Rises", year: 2012 },
    { tmdb: 3, title: "Dark Waters", year: 2019 },
    { tmdb: 4, title: "Harry Potter and the Sorcerer's Stone", alts: ["Harry Potter and the Philosopher's Stone"], year: 2001 },
    { tmdb: 5, title: "Fast & Furious", year: 2009 },
  ];
  assert.deepEqual(suggestFilms("d", list), []);
  assert.deepEqual(suggestFilms("dark", list).map((s) => s.tmdb), [3, 1, 2]);
  assert.deepEqual(suggestFilms("knight", list).map((s) => s.tmdb), [1, 2]);
  assert.equal(suggestFilms("philosopher", list)[0].title, "Harry Potter and the Philosopher's Stone");
  assert.deepEqual(suggestFilms("fast and", list).map((s) => s.tmdb), [5]);
  assert.equal(suggestFilms("ar", FILMS).length, 6);
});

test("suggestions: British and American spellings find the same film, even half typed", () => {
  const list = [{ tmdb: 1, title: "The Color Purple", year: 1985 }, { tmdb: 2, title: "The Favourite", year: 2018 }, { tmdb: 3, title: "The Equalizer", year: 2014 }];
  for (const q of ["the colo", "the colou", "the colour", "the colour pur", "the color pur"]) assert.deepEqual(suggestFilms(q, list).map((s) => s.title), ["The Color Purple"], q);
  assert.equal(suggestFilms("the favorite", list)[0].title, "The Favourite");
  assert.equal(suggestFilms("the equaliser", list)[0].title, "The Equalizer");
  const totoro = FILMS.find((f) => f.tmdb === 8392);
  assert.equal(totoro.title, "My Neighbour Totoro");
  assert.equal(suggestFilms("my neighbour", FILMS)[0].title, "My Neighbour Totoro");
});
