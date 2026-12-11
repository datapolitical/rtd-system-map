// How each route runs now, said for its card (live-now.js nowPhrase). Live sets it while on and
// empties it when off; pick.js reads it. A module of its own so the map's picking code does not
// load the rest of Live, and so nothing hangs off globalThis.
let phrases = {};
export const setLivePhrases = (next) => { phrases = next ?? {}; };
export const livePhrase = (route) => phrases[route] ?? null;
