// Pure game logic shared by the browser app, the scripts and the tests.

/** Puzzle #1. Walls are built ahead from this date; change it only before launch. */
export const LAUNCH = "2026-12-14";

/** Each day's puzzle starts at 9pm the evening before, in the player's local time. */
export const RESET_HOUR = 21;

const DAY_MS = 86400000;

/** Strip accents: "Léon" -> "Leon". */
export function stripAccents(s) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Local calendar date as "YYYY-MM-DD". */
export function dateKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The date of the puzzle being played at a given moment: from 9pm onwards, it's tomorrow's. */
export function puzzleDateKey(now = new Date()) {
  if (now.getHours() < RESET_HOUR) return dateKey(now);
  return dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
}

/** Milliseconds until the next puzzle starts (the next local 9pm). */
export function msUntilNextPuzzle(now = new Date()) {
  let next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), RESET_HOUR);
  if (next <= now) next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, RESET_HOUR);
  return next - now;
}

const utc = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Puzzle number for a "YYYY-MM-DD" date: 1 on launch day, increasing by one each day. */
export function dayNumber(key, launch = LAUNCH) {
  return Math.round((utc(key) - utc(launch)) / DAY_MS) + 1;
}

/** The "YYYY-MM-DD" date of puzzle n. */
export function dateOfPuzzle(n, launch = LAUNCH) {
  return new Date(utc(launch) + (n - 1) * DAY_MS).toISOString().slice(0, 10);
}

/** Small seeded PRNG (mulberry32), so everyone gets the same wall on the same day. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled(arr, rand) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * A rough series name from a title, as a backstop for series TMDB splits into separate
 * collections: "Toy Story 4", "Spider-Man: No Way Home" -> "toystory", "spiderman".
 * (Same as Missing Vowels.)
 */
export function seriesName(title) {
  return stripAccents(title)
    .toLowerCase()
    .replace(/^the\s+/, "")
    .split(":")[0]
    .replace(/\s+(part|chapter|vol\.?|volume)?\s*([0-9]+|[ivx]+)$/, "")
    .replace(/[^a-z0-9]/g, "");
}

/** The 16 tiles of a wall in the order they're laid out: [{ id, name, group }]. */
export function tiles(wall) {
  const all = wall.groups.flatMap((g, gi) => g.cast.map(([id, name]) => ({ id, name, group: gi })));
  return wall.order.map((i) => all[i]);
}
