# Cast Wall: a daily film-cast puzzle

Every day you get a wall of 16 actors: the top 4 billed cast of 4 films. Sort them into their 4 casts, then name each film. 1 point per group, 1 per film, and 2 bonus points for a perfect game, for 10 in total.

It uses the same films as [Missing Movie Vowels](https://github.com/jim0thy/movie-missing-vowels), with casts from [TMDB](https://www.themoviedb.org/).

**Status:** the data pipeline is here (casts and pre-built walls). The game screens come next.

## How the walls are made

- `scripts/fetch-casts.mjs` reads the Missing Vowels film list and stores each film's top 10 billed cast in `src/casts.js` (TMDB person id, name, popularity, headshot). Only new films are fetched.
- `scripts/build-walls.mjs` keeps `src/walls.js` 4 weeks ahead and writes [WALLS.md](WALLS.md), a readable list of upcoming walls.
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
