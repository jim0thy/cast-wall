// Loaded by main.js. Imports carry the same ?v= version so the browser never mixes
// these files with older cached copies.
const v = new URL(import.meta.url).search;
const { WALLS } = await import(`./walls.js${v}`);
const { PREVIEWS } = await import(`./previews.js${v}`);
const { FILMS, PROFILES } = await import(`./answers.js${v}`);
const core = await import(`./core.js${v}`);
const {
  puzzleDateKey, dayNumber, dateOfPuzzle, LAUNCH, tiles, newGame, checkGroup, checkTime, timeLeft,
  groupOrder, nameFilm, score, formatTime, shareText, msUntilNextPuzzle, shuffled, suggestFilms,
  FREE_ROWS, MAX_STRIKES,
} = core;

const $ = (id) => document.getElementById(id);
const STORAGE_PREFIX = "cast-wall:";
const filmById = new Map(FILMS.map((f) => [f.tmdb, f]));

// ---- today's wall ----
// Before launch (or if the wall list ever runs out) a preview wall is played instead,
// built from films that no daily wall uses.
const today = puzzleDateKey();
const puzzleNo = dayNumber(today);
let wall = WALLS.find((w) => w.n === puzzleNo && !w.skip);
let label = `#${puzzleNo}`;
const isPreview = !wall;
if (isPreview) {
  wall = PREVIEWS[((puzzleNo % PREVIEWS.length) + PREVIEWS.length) % PREVIEWS.length];
  label = "Preview";
  const note = $("preview-note");
  const launch = new Date(`${LAUNCH}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  note.textContent = puzzleNo < 1
    ? `Preview: Cast Wall starts properly on ${launch}. Until then there's a practice wall each day.`
    : "Preview wall: today's wall isn't ready, so here's a practice one.";
  note.hidden = false;
}
// Special walls (Christmas Day, New Year): an emoji in the label and share text, and their
// own intro. Decorations run from Christmas Eve to Boxing Day, and from 9pm on New Year's
// Eve to 9pm on New Year's Day; ?festive or ?festive=newyear previews them on any day.
const SPECIAL_WALLS = {
  christmas: { emoji: "🎄", title: "Sixteen actors. Four Christmas films.", badge: "Christmas Day special" },
  newyear: { emoji: "🎆", title: "Sixteen actors. Four films for New Year's Eve.", badge: "New Year's Eve special" },
};
const festive = await import(`./festive.js${v}`);
{
  const special = !isPreview && SPECIAL_WALLS[wall.theme];
  if (special) {
    label = `${special.emoji} ${label}`;
    const intro = $("screen-intro");
    intro.querySelector(".intro-title").textContent = special.title;
    intro.querySelector(".intro-title").before(festive.badge(special.badge, wall.theme));
  }
  const theme = festive.festiveTheme();
  if (theme) festive.decorate({ theme, caps: ["#wall", ".result-screen", ".btn.primary"], hat: ".wordmark .word" });
}
$("puzzle-label").textContent = label;
const TILES = tiles(wall);
const wallKey = wall.groups.map((g) => g.tmdb).join(",");

// ---- saved progress ----
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_PREFIX + today));
    if (s && s.wall === wallKey && s.game) return s.game;
  } catch {}
  return newGame();
}
function save() {
  try {
    localStorage.setItem(STORAGE_PREFIX + today, JSON.stringify({ wall: wallKey, game }));
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(STORAGE_PREFIX) && k !== STORAGE_PREFIX + today && !k.endsWith("reloaded-for")) localStorage.removeItem(k);
    }
  } catch {}
}
let game = load();
const set = (g) => { game = g; save(); };

// ---- screens ----
function show(name) {
  for (const s of ["intro", "wall", "names", "results"]) $(`screen-${s}`).hidden = s !== name;
  document.body.dataset.screen = name;
  window.scrollTo(0, 0);
}

// ---- the wall ----
let selected = [];
let layout = [...TILES.keys()]; // positions in display order; Shuffle reorders the unsolved ones
let ticker = null;
let justFound = Infinity; // rows found before this render don't animate again

/** Shrink a name until it fits its tile (long names and long single words). */
function fit(el) {
  const box = el.parentElement;
  let size = 17;
  el.style.fontSize = "";
  box.style.fontSize = `${size}px`;
  const maxW = box.clientWidth - 8, maxH = box.clientHeight - 8;
  while (size > 9 && (el.scrollWidth > maxW || el.offsetHeight > maxH)) {
    size -= 0.5;
    box.style.fontSize = `${size}px`;
  }
}

function nameSpan(name) {
  const s = document.createElement("span");
  s.textContent = name;
  return s;
}

function renderWall() {
  const el = $("wall");
  el.replaceChildren();
  el.classList.toggle("frozen", !!game.ended);
  const rowFor = (gi, cls) => {
    const row = document.createElement("div");
    row.className = `row-solved ${cls}`;
    row.setAttribute("role", "group");
    const names = wall.groups[gi].cast.map((a) => a[1]);
    row.setAttribute("aria-label", names.join(", "));
    for (const n of names) { const cell = document.createElement("span"); cell.append(nameSpan(n)); row.append(cell); }
    return row;
  };
  game.found.forEach((gi, i) => el.append(rowFor(gi, `c${i}${i >= justFound ? " new" : ""}`)));
  justFound = game.found.length;
  if (game.ended) {
    for (const gi of groupOrder(game).slice(game.found.length)) el.append(rowFor(gi, "revealed"));
  } else {
    for (const pos of layout) {
      const t = TILES[pos];
      if (game.found.includes(t.group)) continue;
      const b = document.createElement("button");
      b.className = "tile" + (selected.includes(pos) ? " selected" : "");
      b.setAttribute("aria-pressed", selected.includes(pos));
      b.append(nameSpan(t.name));
      b.addEventListener("click", () => toggle(pos));
      el.append(b);
    }
  }
  for (const s of el.querySelectorAll(".tile > span, .row-solved > span > span")) fit(s);
  renderStatus();
  $("wall-actions").hidden = !!game.ended;
  $("to-names-btn").hidden = !game.ended;
}

function renderStatus() {
  const left = timeLeft(game);
  const clock = $("clock");
  const secs = Math.ceil(left / 1000);
  clock.textContent = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  clock.classList.toggle("low", !game.ended && left <= 20000);
  const st = $("strikes");
  if (game.found.length < FREE_ROWS) {
    st.textContent = `Free guesses until ${FREE_ROWS} rows are done`;
  } else {
    const pips = document.createElement("span");
    pips.className = "pips";
    for (let i = 0; i < MAX_STRIKES; i++) {
      const d = document.createElement("span");
      if (i < game.strikes) d.className = "wrong";
      pips.append(d);
    }
    st.replaceChildren(document.createTextNode("Strikes"), pips);
    st.setAttribute("aria-label", `${game.strikes} of ${MAX_STRIKES} strikes used`);
  }
}

function toast(text, cls = "") {
  const t = $("toast");
  t.textContent = text;
  t.className = `feedback ${cls}`;
}

// Selecting a fourth name checks the group straight away (after a beat, so you see it).
let checking = false;
function toggle(pos) {
  if (game.ended || checking) return;
  const i = selected.indexOf(pos);
  if (i > -1) selected.splice(i, 1);
  else if (selected.length < 4) selected.push(pos);
  toast("");
  renderWall();
  if (selected.length === 4) {
    checking = true;
    setTimeout(() => { checking = false; check(); }, 220);
  }
}

function check() {
  const { game: g, result } = checkGroup(wall, game, selected);
  if (result === "ignored") return;
  if (result === "repeat") { selected = []; toast("You've already tried those four.", "bad"); renderWall(); return; }
  set(g);
  if (result === "correct") {
    selected = [];
    justFound = game.found.length - (game.ended ? 2 : 1);
    toast(game.ended ? "Wall complete!" : "That's a cast.", "good");
    // Sparkles from the row just found (only on Christmas Day).
    requestAnimationFrame(() => festive.celebrate(document.querySelector("#wall .row-solved:last-of-type"), { big: game.ended }));
  } else {
    const wall_ = $("wall");
    wall_.classList.remove("shake"); void wall_.offsetWidth; wall_.classList.add("shake");
    const free = game.found.length < FREE_ROWS;
    toast(result === "one-away" ? "One away…" : free ? "Not a cast. (Free guess)" : "Not a cast.", "bad");
    selected = [];
  }
  if (game.ended) endWall();
  renderWall();
}

function endWall() {
  clearInterval(ticker);
  if (game.ended === "strikes") toast("Three strikes. Here's how the wall fits.", "bad");
  if (game.ended === "time") toast("Time's up. Here's how the wall fits.", "bad");
}

function tick() {
  const g = checkTime(game);
  if (g !== game) { set(g); selected = []; endWall(); renderWall(); return; }
  renderStatus();
}

function startWall() {
  if (game.startedAt == null) set({ ...game, startedAt: Date.now() });
  show("wall");
  renderWall();
  const g = checkTime(game);
  if (g !== game) { set(g); endWall(); renderWall(); }
  if (!game.ended) ticker = setInterval(tick, 200);
}

$("start-btn").addEventListener("click", startWall);
$("clear-btn").addEventListener("click", () => { selected = []; toast(""); renderWall(); });
$("shuffle-btn").addEventListener("click", () => {
  layout = shuffled(layout, Math.random);
  renderWall();
});
$("to-names-btn").addEventListener("click", showNames);
window.addEventListener("resize", () => { if (document.body.dataset.screen === "wall") renderWall(); });

// ---- naming the films ----
const colourOf = (gi) => {
  const i = game.found.indexOf(gi);
  return i > -1 ? `var(--g${i})` : "var(--rule)";
};

function posterImg(film, width = "w154") {
  if (!film?.poster) return null;
  const img = new Image();
  img.src = `https://image.tmdb.org/t/p/${width}${film.poster}`;
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";
  img.onerror = () => img.remove();
  return img;
}

function showNames() {
  show("names");
  renderNames();
  document.querySelector("#name-cards input")?.focus({ preventScroll: true });
}

function renderNames() {
  const list = $("name-cards");
  list.replaceChildren();
  // One velvet button per view: only the first film still to name gets it.
  const current = groupOrder(game).find((gi) => !game.films[gi]);
  for (const gi of groupOrder(game)) {
    const li = document.createElement("li");
    li.className = "name-card";
    li.style.setProperty("--c", colourOf(gi));
    const cast = document.createElement("p");
    cast.className = "cast";
    for (const a of wall.groups[gi].cast) cast.append(nameSpan(a[1]));
    li.append(cast);
    const answer = game.films[gi];
    if (!answer) {
      const form = document.createElement("form");
      form.autocomplete = "off";
      form.className = "guess inline";
      const listId = `suggest-${gi}`;
      form.innerHTML = `<div class="field"><input type="text" placeholder="Which film?" aria-label="Film title" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go"
          role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${listId}" />
          <ul class="suggest" id="${listId}" role="listbox" hidden></ul></div>
        <button type="submit" class="btn ${gi === current ? "primary" : "quiet"}">Guess</button><button type="button" class="btn quiet pass">Pass</button>`;
      const input = form.querySelector("input");
      const pick = autocomplete(input, form.querySelector(".suggest"));
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (pick()) return; // Enter on a highlighted suggestion fills it in first
        if (input.value.trim()) answerFilm(gi, input.value);
      });
      form.querySelector(".pass").addEventListener("click", () => answerFilm(gi, ""));
      li.append(form);
    } else {
      const film = filmById.get(answer.tmdb ?? wall.groups[gi].tmdb);
      const div = document.createElement("div");
      div.className = "answer";
      const text = document.createElement("div");
      text.innerHTML = `<p class="verdict ${answer.correct ? "good" : "bad"}">${answer.correct ? "✓ Correct" : "✗ It was"}</p><p class="film-title"></p>${!answer.correct && answer.guess ? '<p class="you-said"></p>' : ""}`;
      text.querySelector(".film-title").textContent = `${film.title} (${film.year})`;
      if (text.querySelector(".you-said")) text.querySelector(".you-said").textContent = `You said “${answer.guess}”`;
      const thumb = document.createElement("div");
      thumb.className = "thumb";
      const img = posterImg(film, "w92");
      if (img) thumb.append(img);
      div.append(text, thumb);
      li.append(div);
    }
    list.append(li);
  }
  $("to-results-btn").hidden = !game.finished;
}

/**
 * Suggest titles from every film in the list as the player types. Tapping one (or
 * highlighting it with the arrow keys and pressing Enter) fills the box; Guess submits.
 * Returns a function that fills in the highlighted suggestion, if there is one.
 */
function autocomplete(input, list) {
  let items = [];
  let active = -1;
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
  const fill = (s) => { input.value = s.title; close(); input.focus({ preventScroll: true }); };
  const draw = () => {
    list.replaceChildren(...items.map((s, i) => {
      const li = document.createElement("li");
      li.id = `${list.id}-${i}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", i === active);
      li.innerHTML = `<span class="t"></span> <span class="y">${s.year}</span>`;
      li.querySelector(".t").textContent = s.title;
      // pointerdown, so the box keeps focus (and the phone keyboard stays up).
      li.addEventListener("pointerdown", (e) => { e.preventDefault(); fill(s); });
      return li;
    }));
    list.hidden = !items.length;
    input.setAttribute("aria-expanded", String(!!items.length));
    if (active > -1) input.setAttribute("aria-activedescendant", `${list.id}-${active}`);
    else input.removeAttribute("aria-activedescendant");
  };
  input.addEventListener("input", () => {
    items = suggestFilms(input.value, FILMS);
    // Already typed in full: nothing left to suggest.
    if (items.length === 1 && items[0].title.toLowerCase() === input.value.trim().toLowerCase()) items = [];
    active = -1;
    draw();
  });
  input.addEventListener("keydown", (e) => {
    if (list.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = items.length;
      active = e.key === "ArrowDown" ? (active + 1) % n : active <= 0 ? n - 1 : active - 1;
      draw();
    } else if (e.key === "Escape") close();
  });
  input.addEventListener("blur", () => setTimeout(close, 100));
  return () => {
    if (list.hidden || active < 0) return false;
    fill(items[active]);
    return true;
  };
}

function answerFilm(gi, text) {
  const { game: g } = nameFilm(wall, game, gi, text, FILMS);
  set(g);
  renderNames();
  if (g.films[gi]?.correct) festive.celebrate(document.querySelectorAll("#name-cards > li")[gi]);
  const next = document.querySelector("#name-cards input");
  if (next) next.focus({ preventScroll: true });
  else $("to-results-btn").focus({ preventScroll: true });
}
$("to-results-btn").addEventListener("click", showResults);

// ---- results ----
const filmUrl = (f) => `https://letterboxd.com/tmdb/${f.tmdb}/`;

function showResults() {
  const s = score(game);
  $("score").textContent = s.total;
  $("stat-groups").textContent = `${s.groups}/4`;
  $("stat-films").textContent = `${s.films}/4`;
  $("stat-bonus").textContent = s.bonus ? "+2" : "0";
  $("stat-time").textContent = formatTime(game.wallMs ?? 0).replace(/\.\d$/, "");

  const rows = $("score-rows");
  rows.replaceChildren();
  for (const gi of groupOrder(game)) {
    const r = document.createElement("div");
    r.className = "r";
    for (let k = 0; k < 4; k++) {
      const sq = document.createElement("span");
      sq.className = "sq";
      if (game.found.includes(gi)) sq.style.setProperty("--c", colourOf(gi));
      r.append(sq);
    }
    const m = document.createElement("span");
    m.className = "mark";
    m.textContent = game.films[gi]?.correct ? "🎬" : "❌";
    r.append(m);
    rows.append(r);
  }

  const list = $("result-list");
  list.replaceChildren();
  for (const gi of groupOrder(game)) {
    const group = wall.groups[gi];
    const f = filmById.get(group.tmdb);
    const answer = game.films[gi];
    const li = document.createElement("li");
    li.style.setProperty("--c", colourOf(gi));
    const found = game.found.includes(gi);
    li.innerHTML = `
      <div class="review">
        <p class="outcome"><span class="dot" aria-hidden="true"></span>${found ? "Found on the wall" : "Not found"} · ${answer?.correct ? "Named" : "Not named"}</p>
        <p class="film"><a class="title" target="_blank" rel="noopener"></a> <span class="year">${f.year}</span></p>
        <ul class="people detail"></ul>
      </div>
      <a class="poster poster-thumb" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true"></a>`;
    const a = li.querySelector(".title");
    a.textContent = f.title;
    a.href = filmUrl(f);
    a.title = `${f.title} on Letterboxd`;
    const poster = li.querySelector(".poster");
    poster.href = filmUrl(f);
    const img = posterImg(f);
    if (img) poster.append(img);
    const people = li.querySelector(".people");
    for (const [id, name] of group.cast) {
      const p = document.createElement("li");
      const face = document.createElement("span");
      face.className = "face";
      if (PROFILES[id]) {
        const im = new Image();
        im.src = `https://image.tmdb.org/t/p/w185${PROFILES[id]}`;
        im.alt = "";
        im.loading = "lazy";
        im.onerror = () => { im.remove(); face.textContent = initials(name); };
        face.append(im);
      } else face.textContent = initials(name);
      p.append(face, document.createTextNode(name));
      people.append(p);
    }
    list.append(li);
  }
  show("results");
  setTimeout(() => festive.celebrate(document.querySelector("#screen-results .score"), { big: true }), 250);
  startCountdown();
}

const initials = (n) => n.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();

$("share-btn").addEventListener("click", async () => {
  const text = shareText(game, label, location.href.split(/[?#]/)[0]);
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ text });
      return;
    }
    await navigator.clipboard.writeText(text);
    $("share-msg").textContent = "Copied to clipboard";
  } catch {
    $("share-msg").textContent = text;
  }
});

// ---- 9pm reset ----
let countdownTimer = null;
function startCountdown() {
  const update = () => {
    const ms = msUntilNextPuzzle();
    const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
    $("countdown").textContent = h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`;
  };
  update();
  clearInterval(countdownTimer);
  countdownTimer = setInterval(update, 1000);
}
// If the page stays open past 9pm before starting or after finishing, load the new wall.
// (A game in progress is allowed to finish.)
setInterval(() => {
  if (puzzleDateKey() !== today && (game.startedAt == null || game.finished)) location.reload();
}, 15000);

// ---- boot ----
if (game.finished) showResults();
else if (game.ended) showNames();
else if (game.startedAt != null) startWall();
else show("intro");

// For the tests and for poking around in the console.
window.castWall = { wall, get game() { return game; }, dateOfPuzzle };
