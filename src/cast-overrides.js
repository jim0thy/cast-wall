// Hand fixes for films where TMDB's billing order isn't the poster billing.
// Key: TMDB film id. Value: actor names in the billing order to use (at least 4).
// These actors go first, in this order; the rest of TMDB's cast follows.
// Re-run `npm run fetch-casts -- --refresh <tmdb id>` after changing one.
export const CAST_OVERRIDES = {
};

// Films never used on a wall (TMDB film ids), for example a cast that only makes sense
// to fans, or a film whose top 4 is dominated by one-scene cameos.
export const EXCLUDE = [
];
