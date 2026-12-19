// Builds daily walls from the cast list. Used by scripts/build-walls.mjs and the tests;
// the browser never runs this, it only reads the finished walls in src/walls.js.
//
// A wall is 4 films and the top 4 billed actors of each. A wall is only accepted if:
//   - the 4 casts share no actor, and no two films are from the same series
//   - at most one film is animated, and the films span at least 2 decades
//   - no other set of 4 names on the wall sits inside the top 6 cast of any film we know,
//     so there is exactly one right answer
//   - no actor has been on a wall in the last (or next) ACTOR_GAP days, and no film in
//     the last FILM_GAP days, where the list allows
// Among the walls that pass, it prefers films that have gone longest without appearing,
// and a few tempting false links ("red herrings") between groups.

import { mulberry32, shuffled, seriesName, stripAccents } from "./core.js";

export const TOP = 4; // actors per film on the wall
export const INDEX_TOP = 6; // billing depth used for the one-right-answer check and for answers
export const ACTOR_GAP = 14;
export const FILM_GAP = 365;
export const TARGET_HERRINGS = 3;
export const MIN_POPULARITY = 1; // TMDB person popularity floor for the top 4

const isSkipped = (w) => w.skip === true;

/** Films that can be used on a wall: 4 distinct, recognisable top-billed actors. */
export function eligibleFilms(casts, { minPopularity = MIN_POPULARITY, exclude = [] } = {}) {
  const ex = new Set(exclude);
  return casts.filter((f) => {
    if (ex.has(f.tmdb) || f.retired) return false;
    // A foreign-language cartoon's cast is its original voice cast, which few players know.
    if (f.animated && f.lang && f.lang !== "en") return false;
    const top = f.cast.slice(0, TOP);
    if (top.length < TOP || new Set(top.map((a) => a[0])).size < TOP) return false;
    return top.every((a) => (a[2] ?? 0) >= minPopularity);
  });
}

/** Every known film's top INDEX_TOP actor ids, and for each actor the films they're in. */
export function buildIndex(casts) {
  const films = casts.map((f) => ({ tmdb: f.tmdb, title: f.title, ids: new Set(f.cast.slice(0, INDEX_TOP).map((a) => a[0])) }));
  const byActor = new Map();
  for (const f of films) for (const id of f.ids) (byActor.get(id) ?? byActor.set(id, []).get(id)).push(f);
  return { films, byActor };
}

/**
 * A film (other than the intended answers) whose top cast holds 4 or more of the wall's
 * names from at least 2 different groups: a second right answer. Returns it, or null.
 */
export function findFalseGroup(groups, index, answerIds = new Set()) {
  const hits = new Map(); // film -> group numbers of the wall actors in it
  groups.forEach((g, gi) => g.forEach((id) => {
    for (const f of index.byActor.get(id) ?? []) if (!answerIds.has(f.tmdb)) (hits.get(f) ?? hits.set(f, []).get(f)).push(gi);
  }));
  for (const [f, gs] of hits) if (gs.length >= 4 && new Set(gs).size >= 2) return f;
  return null;
}

const firstName = (n) => stripAccents(n).toLowerCase().split(/\s+/)[0];
const surname = (n) => stripAccents(n).toLowerCase().split(/\s+/).at(-1);

/**
 * Tempting false links between actors in different groups: they share another film's top
 * cast, a first name or a surname. Returns [{ a, b, why }] with actor names.
 */
export function findHerrings(groups, names, index, answerIds = new Set()) {
  const out = [];
  for (let g1 = 0; g1 < groups.length; g1++) for (let g2 = g1 + 1; g2 < groups.length; g2++) {
    for (const a of groups[g1]) for (const b of groups[g2]) {
      const [na, nb] = [names.get(a), names.get(b)];
      const film = (index.byActor.get(a) ?? []).find((f) => !answerIds.has(f.tmdb) && f.ids.has(b));
      if (film) out.push({ a: na, b: nb, why: `both in ${film.title}` });
      else if (firstName(na) === firstName(nb)) out.push({ a: na, b: nb, why: "same first name" });
      else if (surname(na) === surname(nb)) out.push({ a: na, b: nb, why: "same surname" });
    }
  }
  return out;
}

const seriesKeys = (f) => [`t:${seriesName(f.title)}`, ...(f.collection ? [`c:${f.collection}`] : [])];

/** Check 4 films as a wall. Returns { ok, reason?, herrings? }. */
export function checkWall(films, index) {
  const series = new Set();
  for (const f of films) for (const s of seriesKeys(f)) {
    if (series.has(s)) return { ok: false, reason: "same series" };
    series.add(s);
  }
  if (films.filter((f) => f.animated).length > 1) return { ok: false, reason: "two animated films" };
  if (new Set(films.map((f) => Math.floor(f.year / 10))).size < 2) return { ok: false, reason: "all one decade" };
  const groups = films.map((f) => f.cast.slice(0, TOP).map((a) => a[0]));
  const all = groups.flat();
  if (new Set(all).size !== all.length) return { ok: false, reason: "shared actor" };
  const answerIds = new Set(films.map((f) => f.tmdb));
  // Answer films count too: an actor from another group billed 5th or 6th in one would be a second answer.
  const extra = findFalseGroup(groups, index);
  if (extra) return { ok: false, reason: `second answer: ${extra.title}` };
  const names = new Map(films.flatMap((f) => f.cast.slice(0, TOP).map((a) => [a[0], a[1]])));
  return { ok: true, herrings: findHerrings(groups, names, index, answerIds) };
}

/** Which days each film and actor appears on, from the existing walls (skipped ones left out). */
export function usage(walls) {
  const films = new Map();
  const actors = new Map();
  const add = (m, k, n) => (m.get(k) ?? m.set(k, []).get(k)).push(n);
  for (const w of walls) {
    if (isSkipped(w)) continue;
    for (const g of w.groups) {
      add(films, g.tmdb, w.n);
      for (const [id] of g.cast) add(actors, id, w.n);
    }
  }
  return { films, actors };
}

const near = (days = [], n, gap) => days.some((d) => d !== n && Math.abs(d - n) < gap);

/** Build the wall for puzzle n, given every other wall (for spacing). */
export function dealWall(pool, index, n, use, { tries = 4000 } = {}) {
  const rand = mulberry32(0xca57 ^ Math.imul(n, 0x9e3779b1));
  const lastUsed = (f) => Math.max(0, ...(use.films.get(f.tmdb) ?? []).filter((d) => d < n));
  const okSpacing = (f) => !near(use.films.get(f.tmdb), n, FILM_GAP)
    && f.cast.slice(0, TOP).every((a) => !near(use.actors.get(a[0]), n, ACTOR_GAP));

  const ranked = pool
    .map((f) => ({ f, r: rand(), u: lastUsed(f), spaced: okSpacing(f) }))
    .sort((a, b) => b.spaced - a.spaced || a.u - b.u || a.r - b.r);

  for (const size of [60, 150, ranked.length]) {
    const cand = ranked.slice(0, size);
    if (cand.length < 4) break;
    let best = null;
    for (let t = 0; t < tries; t++) {
      const pick = new Set();
      while (pick.size < 4) pick.add(Math.floor(rand() * cand.length));
      const idx = [...pick].sort((a, b) => a - b);
      const films = idx.map((i) => cand[i].f);
      const check = checkWall(films, index);
      if (!check.ok) continue;
      const spacingPenalty = idx.filter((i) => !cand[i].spaced).length * 10;
      const score = Math.abs(check.herrings.length - TARGET_HERRINGS) + idx.reduce((s, i) => s + i, 0) / size + spacingPenalty;
      if (!best || score < best.score) best = { films, score, herrings: check.herrings };
    }
    if (best) {
      const groups = shuffled(best.films, rand).map((f) => ({ tmdb: f.tmdb, cast: f.cast.slice(0, TOP).map((a) => [a[0], a[1]]) }));
      const order = shuffled([...Array(16).keys()], rand);
      return { n, groups, order, herrings: best.herrings };
    }
  }
  throw new Error(`No valid wall for puzzle ${n}: the cast list is too small or too tangled.`);
}

/**
 * Bring the wall list up to `count` walls. Published walls are kept as they are; walls
 * after `firstEditable - 1` that are marked skip are rebuilt. Returns the new list.
 */
export function extendWalls(walls, casts, count, { firstEditable = 1, exclude = [], minPopularity } = {}) {
  const pool = eligibleFilms(casts, { exclude, minPopularity });
  const index = buildIndex(casts);
  const out = walls.slice();
  const strip = ({ herrings, ...w }) => w;
  for (let i = 0; i < out.length; i++) {
    if (out[i].n < firstEditable || out[i].theme) continue; // themed walls are picked by hand
    // Rebuild upcoming walls marked skip, or that use a film no longer allowed.
    const usable = out[i].groups.every((g) => pool.some((f) => f.tmdb === g.tmdb));
    if (isSkipped(out[i]) || !usable) out[i] = strip(dealWall(pool, index, out[i].n, usage(out)));
  }
  while (out.length < count) {
    const n = out.length + 1;
    out.push(strip(dealWall(pool, index, n, usage(out))));
  }
  return out;
}
