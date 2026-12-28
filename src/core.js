// Pure game logic shared by the browser app, the scripts and the tests.

/** Puzzle #1. Walls are built ahead from this date; change it only before launch. */
export const LAUNCH = "2026-12-03";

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

// ---------- answers ----------

/**
 * Canonical forms for comparing film titles (as in Missing Vowels): capitals, accents and
 * punctuation don't matter, "&" reads as "and", hyphens and slashes may be typed as nothing
 * or as a space. On top of that, a leading "The" is optional and Roman numerals read as
 * numbers ("Rocky II" = "rocky 2").
 */
const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
export function answerForms(s) {
  const base = stripAccents(s).toLowerCase().replace(/\s*[&+]\s*/g, " and ");
  const tidy = (t) => t.replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim()
    .replace(/^the /, "")
    .split(" ").map((w) => ROMAN[w] ?? w).join(" ");
  return [...new Set([tidy(base.replace(/[-\/]/g, "")), tidy(base.replace(/[-\/]/g, " "))])];
}

function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** Typos allowed for a title of this length (spaces ignored): none for short titles. */
const slack = (len) => (len < 5 ? 0 : len < 10 ? 1 : 2);
const digits = (s) => s.replace(/\D/g, "");

/** Whether a typed guess names this film (its title or any alternative title). */
export function titleMatches(guess, film, { exact = false } = {}) {
  const gs = answerForms(guess).filter(Boolean);
  if (!gs.length) return false;
  for (const t of [film.title, ...(film.alts ?? [])]) for (const a of answerForms(t)) for (const g of gs) {
    if (a === g) return true;
    if (exact) continue;
    const [x, y] = [a.replace(/ /g, ""), g.replace(/ /g, "")];
    if (digits(x) !== digits(y)) continue; // "Rocky 2" is never "Rocky 4"
    if (levenshtein(x, y) <= slack(x.length)) return true;
  }
  return false;
}

/** Every known film whose top-billed cast includes all of these actor ids. */
export function filmsWithCast(ids, films) {
  return films.filter((f) => ids.every((id) => f.cast.includes(id)));
}

/** The film a guess names for a group, or null. Any film with all 4 actors counts. */
export function matchFilm(guess, group, films) {
  const ids = group.cast.map((a) => a[0]);
  const options = filmsWithCast(ids, films);
  if (!options.some((f) => f.tmdb === group.tmdb)) options.unshift({ tmdb: group.tmdb, title: "", alts: [] });
  const exact = options.find((f) => titleMatches(guess, f, { exact: true }));
  if (exact) return exact;
  // A guess that is exactly another film's title isn't a typo ("Aliens" for "Alien").
  if (films.some((f) => !options.includes(f) && titleMatches(guess, f, { exact: true }))) return null;
  return options.find((f) => titleMatches(guess, f)) ?? null;
}

// ---------- the game ----------

export const WALL_SECONDS = 150; // the countdown on the wall
export const MAX_STRIKES = 3;
export const FREE_ROWS = 2; // wrong guesses are free until this many rows are complete

export function newGame() {
  return { found: [], tried: [], misses: 0, strikes: 0, startedAt: null, wallMs: null, ended: null, films: [null, null, null, null], finished: false };
}

/**
 * Check 4 selected tiles (positions on the wall, 0-15). Returns { game, result, group }
 * where result is "correct", "one-away", "wrong" or "repeat" (the same wrong four again,
 * which costs nothing). Doesn't change the game passed in.
 */
export function checkGroup(wall, game, positions, now = Date.now()) {
  if (game.ended || positions.length !== 4) return { game, result: "ignored" };
  const ts = tiles(wall);
  const picked = positions.map((p) => ts[p]);
  const counts = [0, 0, 0, 0];
  for (const t of picked) counts[t.group]++;
  const g = { ...game, found: game.found.slice(), tried: game.tried.slice() };
  const full = counts.indexOf(4);
  if (full > -1 && !g.found.includes(full)) {
    g.found.push(full);
    if (g.found.length === 3) {
      g.found.push([0, 1, 2, 3].find((i) => !g.found.includes(i)));
      endWall(g, "solved", now);
    }
    return { game: g, result: "correct", group: full };
  }
  const key = picked.map((t) => t.id).sort((a, b) => a - b).join(",");
  if (g.tried.includes(key)) return { game, result: "repeat" };
  g.tried.push(key);
  if (g.found.length >= FREE_ROWS) {
    g.strikes++;
    if (g.strikes >= MAX_STRIKES) endWall(g, "strikes", now);
  } else g.misses++;
  return { game: g, result: counts.includes(3) ? "one-away" : "wrong" };
}

function endWall(g, how, now) {
  g.ended = how;
  g.wallMs = Math.min(WALL_SECONDS * 1000, now - (g.startedAt ?? now));
}

/** Milliseconds left on the wall's countdown. */
export function timeLeft(game, now = Date.now()) {
  if (game.wallMs != null) return Math.max(0, WALL_SECONDS * 1000 - game.wallMs);
  if (game.startedAt == null) return WALL_SECONDS * 1000;
  return Math.max(0, WALL_SECONDS * 1000 - (now - game.startedAt));
}

/** Freeze the wall if the countdown has run out. Returns the (possibly new) game. */
export function checkTime(game, now = Date.now()) {
  if (game.ended || game.startedAt == null || timeLeft(game, now) > 0) return game;
  const g = { ...game };
  endWall(g, "time", now);
  return g;
}

/** Groups in the order they're shown after the wall: found first, then revealed. */
export function groupOrder(game) {
  return [...game.found, ...[0, 1, 2, 3].filter((i) => !game.found.includes(i))];
}

/** Record a film guess for a group. Returns { game, film } (film = the match, or null). */
export function nameFilm(wall, game, group, guess, films) {
  if (!game.ended || game.films[group]) return { game, film: null };
  const film = guess.trim() ? matchFilm(guess, wall.groups[group], films) : null;
  const g = { ...game, films: game.films.slice() };
  g.films[group] = { guess: guess.trim(), correct: !!film, tmdb: film?.tmdb ?? null };
  if (g.films.every(Boolean)) g.finished = true;
  return { game: g, film };
}

export function score(game) {
  const groups = game.found.length;
  const films = game.films.filter((f) => f?.correct).length;
  const bonus = groups === 4 && films === 4 ? 2 : 0;
  return { groups, films, bonus, total: groups + films + bonus };
}

/** 83_400 ms -> "01:23.4" */
export function formatTime(ms) {
  const tenths = Math.floor(ms / 100);
  const m = Math.floor(tenths / 600);
  const s = Math.floor((tenths % 600) / 10);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${tenths % 10}`;
}

/**
 * Each film's share-text square, by its place in wall.groups (the same as --g0..3 in
 * style.css). Never by the order found: every player's row for a film has the same colour,
 * so shared results can be compared.
 */
export const ROW_EMOJI = ["🟨", "🟧", "🟩", "🟪"];

export function shareText(game, label, url = "") {
  const { total } = score(game);
  const rows = groupOrder(game).map((gi) => {
    const found = game.found.includes(gi);
    const sq = (found ? ROW_EMOJI[gi] : "⬛").repeat(4);
    return `${sq} ${game.films[gi]?.correct ? "🎬" : "❌"}`;
  });
  const marks = "❎".repeat(game.misses) + (game.misses && game.strikes ? " " : "") + "✖".repeat(game.strikes);
  const clock = `${game.ended === "time" ? "⌛" : "⏱"} ${formatTime(game.wallMs ?? 0)}`;
  return [`Cast Wall ${label}  ${total}/10`, ...rows, [marks, clock].filter(Boolean).join(" "), url].filter(Boolean).join("\n");
}

// ---------- autocomplete ----------

/**
 * British and American spellings read as the same word, so "colour" matches "color" and
 * "licence" matches "license", whichever the title uses. Only for comparing, never shown.
 * An unfinished "colou" works too, for suggestions as you type. (Same in every game.)
 */
const SPELLINGS = [
  [/(colo|favo|neighbo|hono|humo|rumo|labo|harbo|armo|savio|behavio|flavo|glamo|vapo|parlo|endeavo|odo|vigo|valo|splendo|savo|clamo|tumo)u(?=r|$)/g, "$1"],
  [/\b(theat|cent|fib|lit|(?:kilo|centi|milli)?met|somb|spect|calib|sab|lust)re(s?)\b/g, "$1er$2"],
  [/crystall?i[sz](?=e|i|a)/g, "crystaliz"],
  [/(apolog|real|organ|recogn|critic|equal|galvan|hypnot|mesmer|woman|civil|terror|vandal|normal|special|memor|fantas|idol|immortal|agon|sympath|harmon|modern|polar|pulver|demon|author|final|summar|emphas|monopol|victim|scandal|visual|global|legal|optim|minim|maxim|util|social|energ|colon|traumat|tantal|neutral|mobil|patron|revolution)is(?=e|i|a)/g, "$1iz"],
  [/(anal|paral|catal)ys(?=e|i)/g, "$1yz"],
  [/jewellery/g, "jewelry"],
  [/(travel|cancel|marvel|level|label|model|signal|rival|duel|fuel|jewel|tunnel|counsel|quarrel|total|shovel|channel|panel)l(?=ed|ing|er|or|ous)/g, "$1"],
  [/\b(lic|def|off|pret)ence/g, "$1ense"],
  [/\bpractis/g, "practic"], [/fulfill?/g, "fulfil"], [/skillful/g, "skilful"], [/judgement/g, "judgment"],
  [/\bgrey/g, "gray"], [/\bmum(s?)\b/g, "mom$1"], [/pyjama/g, "pajama"], [/\btyre/g, "tire"],
  [/\bcos(?=y|ie)/g, "coz"], [/\bcheque/g, "check"], [/\bkerb/g, "curb"], [/plough/g, "plow"],
  [/aluminium/g, "aluminum"], [/aeroplane/g, "airplane"], [/moustache/g, "mustache"],
  [/doughnut/g, "donut"], [/sulph/g, "sulf"], [/\bsceptic/g, "skeptic"], [/manoeuvre/g, "maneuver"],
  [/catalogue/g, "catalog"], [/\bprogramme(s?)\b/g, "program$1"], [/\baxe\b/g, "ax"], [/\bwhisky/g, "whiskey"],
];
export const oneSpelling = (s) => SPELLINGS.reduce((t, [from, to]) => t.replace(from, to), s.toLowerCase());

const plain = (s) => oneSpelling(stripAccents(s).toLowerCase().replace(/\s*[&+]\s*/g, " and ").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim());

/**
 * Titles to suggest while typing a film name, from every film in the list (so the list
 * itself gives nothing away). Best first: titles that start with what's typed (with or
 * without "The"), then a word that starts with it, then anywhere in the title.
 * Returns [{ tmdb, title, year }], where title is the name that matched (an alternative
 * title if that's what was typed).
 */
export function suggestFilms(query, films, limit = 6) {
  const q = plain(query);
  if (q.length < 2) return [];
  const best = new Map();
  for (const f of films) {
    for (const name of [f.title, ...(f.alts ?? [])]) {
      const p = plain(name);
      const rank = p.startsWith(q) || p.replace(/^the /, "").startsWith(q) ? 0
        : p.split(" ").some((w) => w.startsWith(q)) ? 1
        : q.length >= 3 && p.includes(q) ? 2 : -1;
      if (rank < 0) continue;
      const cur = best.get(f.tmdb);
      if (!cur || rank < cur.rank) best.set(f.tmdb, { rank, tmdb: f.tmdb, title: name, year: f.year });
    }
  }
  return [...best.values()]
    .sort((a, b) => a.rank - b.rank || a.title.length - b.title.length || a.title.localeCompare(b.title))
    .slice(0, limit)
    .map(({ rank, ...s }) => s);
}
