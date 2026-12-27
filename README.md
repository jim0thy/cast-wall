# Cast Wall: a daily film-cast puzzle

Every day you get a wall of 16 actors: the top 4 billed cast of 4 films. Sort them into their 4 casts, then name each film. 1 point per group, 1 per film, and 2 bonus points for a perfect game, for 10 in total.

It uses the same films as [Missing Movie Vowels](https://github.com/jim0thy/movie-missing-vowels), with casts from [TMDB](https://www.themoviedb.org/).

## How to play

- **The wall.** 16 names in a 4×4 grid. Tap four names and they're checked as soon as the fourth is picked. You have 2:30. Wrong guesses are free until two rows are done; after that you get three strikes. When three casts are found, the last one solves itself.
- **The films.** Then name each film, one guess each. As you type, the box suggests titles from every film in the game (so the suggestions don't give the answer away); tap one to fill it in, then press Guess. Spaces, capitals, punctuation, a leading "The" and small typos don't matter, and Roman numerals match numbers (*Rocky II* = `rocky 2`). If the same four actors also top the billing of another film, that counts too.
- **Scoring.** 1 point per cast found, 1 per film named, and 2 bonus points if you get all 8, for 10 in total.
- **Sharing.** The share text shows each row in the order found (⬛ for revealed), 🎬 or ❌ for each film, ❎ for free misses, ✖ for strikes and the time on the wall. Each film on a wall has the same colour for every player, whatever order they find the rows in, so results can be compared.
- **Same wall for everyone**, new at 9pm local time. Progress is saved in `localStorage`, so a refresh resumes where you left off (the clock keeps running).
- **Before launch** (and if the walls ever run out), the game plays a practice wall from `src/previews.js`, built only from films no daily wall uses.

## Run locally

```sh
npm start          # serves on http://localhost:3000
npm test
```

`npm test` checks the rules and the data, and needs nothing installed. `npm run test:browser` plays the real page in desktop Chrome, Android Chrome and iPhone Safari (once first: `npm install && npx playwright install`). The browser tests are in `e2e/`; they never touch the internet.

Both run on every pull request and every change to `main` (`.github/workflows/test.yml`). With Settings → Pages → Source set to "GitHub Actions", the site is only published if they pass.

The look comes from Auditorium, the shared design system for the daily games (https://jim0thy.com/ds/). `auditorium.css` is a copy, loaded before `style.css`: don't edit it, override its tokens in `style.css`, and run `npm run sync-style` to fetch the latest copy.

After changing any site file, run `npm run stamp` so browsers don't mix old and new files (`npm test` fails if you forget).

## How the walls are made

- `scripts/fetch-casts.mjs` reads the Missing Vowels film list and stores each film's top 10 billed cast in `src/casts.js` (TMDB person id, name, popularity, headshot). Only new films are fetched.
- `scripts/build-walls.mjs` keeps `src/walls.js` 4 weeks ahead and writes [WALLS.md](WALLS.md), a readable list of upcoming walls. It also writes `src/previews.js` and `src/answers.js`, a slim copy of the cast list that the browser uses to check answers and show headshots.
- The rules each wall must pass are at the top of `src/generate.js`. The most important one: no other set of 4 names on the wall may sit inside the top 6 cast of any known film, so there's exactly one right answer.
- Walls also aim for about 3 red herrings: actors in different groups who share another film, a first name or a surname.

**Walls are append-only.** Once built, a wall never changes, so a weekly cast refresh can't alter a puzzle someone has played. To pull an upcoming wall, add `"skip": true` to it in `src/walls.js`; the next build replaces it (only walls at least 2 days ahead).

**Fixing billing.** TMDB's cast order sometimes differs from the poster. Add the right order to `src/cast-overrides.js`, then run `npm run fetch-casts -- --refresh <tmdb id>` and rebuild. Films that should never appear go in `EXCLUDE` in the same file.

Puzzle #1 is `LAUNCH` in `src/core.js`, and a new puzzle starts at 9pm local time, as in Missing Vowels.

## Updating

`.github/workflows/update-walls.yml` runs every Monday (and by hand from the Actions tab). It needs a repository secret called `TMDB_TOKEN` holding your TMDB API Read Access Token (Settings → Secrets and variables → Actions).

To run it locally:

```sh
TMDB_TOKEN=your_read_access_token npm run fetch-casts
npm run build-walls
npm test
```

Behind an HTTPS proxy, run with `NODE_USE_ENV_PROXY=1`.

This product uses the TMDB API but is not endorsed or certified by TMDB.
