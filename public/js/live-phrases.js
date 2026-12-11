// How each route runs now, said for its card (live-now.js nowPhrase). Live sets it while on and
// empties it when off; pick.js reads it. A module of its own so the map's picking code does not
// load the rest of Live, and so nothing hangs off globalThis.
let phrases = {};
const listeners = new Set();
export const setLivePhrases = (next) => { phrases = next ?? {}; for (const fn of listeners) fn(); };
export const livePhrase = (route) => phrases[route] ?? null;
/** Hear every change (Live on/off, the minute roll), so an open card can re-say its line. */
export const onLivePhrases = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
