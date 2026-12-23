// The overlays' one history entry (#1139): Back closes what the rider opened before
// it leaves the site, and never piles up entries to press through.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOverlayHistory, OVERLAYS_STATE } from '../public/js/sheets/overlays.js';

const location = { href: 'https://map.test/#14/39.7/-105' };

// A History with a real entry list: back() only asks for the traversal; settle()
// performs it and fires popstate, as the browser does later.
function fakeHistory(state = null) {
  const entries = [{ state }];
  let at = 0;
  const history = {
    backs: 0,
    fire: null,
    get state() { return entries[at].state; },
    get index() { return at; },
    get length() { return entries.length; },
    entries,
    pushState(s, _t, url) { entries.splice(at + 1); entries.push({ state: s, url }); at++; },
    replaceState(s, _t, url) { entries[at] = { state: s, url }; },
    back() { history.backs++; },
    settle() { if (at > 0) at--; history.fire?.({ state: entries[at].state }); },
  };
  return history;
}

function harness(open = {}) {
  const history = fakeHistory();
  const closes = [];
  const pops = [];
  const now = { mode: false, key: false, search: false, card: false, ...open };
  const closeFn = (name) => { closes.push(name); now[name] = false; };
  const h = createOverlayHistory({
    snapshot: () => ({ ...now }),
    order: ['mode', 'key', 'search', 'card'],
    close: closeFn,
    history,
    location,
    listen: (fn) => { history.fire = fn; },
    onPop: (o) => pops.push({ previous: o.previous, target: o.target, at: o.at }),
  });
  return { now, history, closes, pops, sync: h.sync, close: closeFn, set(name, on) { if (on) { now[name] = true; h.sync(); } else { closeFn(name); h.sync(); } } };
}

test('opening an overlay pushes one entry, and closing it goes back to the page entry', () => {
  const t = harness();
  t.set('card', true);
  assert.equal(t.history.length, 2);
  assert.deepEqual(t.history.state[OVERLAYS_STATE], { mode: false, key: false, search: false, card: true });

  t.set('card', false);
  assert.equal(t.history.backs, 1, 'our own entry is dropped with one Back');
  t.history.settle();
  assert.equal(t.history.index, 0, 'the page entry is current again');
  assert.deepEqual(t.pops.at(-1).target, null);
  // previous has no overlays because the card was closed manually before the Back
  assert.deepEqual(t.pops.at(-1).previous, { mode: false, key: false, search: false, card: false });
});

test('a card opened from the search replaces the search entry instead of stacking one', () => {
  const t = harness();
  t.set('search', true);
  assert.equal(t.history.length, 2);
  t.now.search = false;
  t.set('card', true);
  assert.equal(t.history.length, 2, 'still one entry for the overlays');
  assert.equal(t.history.backs, 0);
  assert.deepEqual(t.history.state[OVERLAYS_STATE], { mode: false, key: false, search: false, card: true });
});

test('Back closes the innermost overlay first and touches no history itself', () => {
  const t = harness({ search: true, card: true, key: false, mode: false });
  t.history.settle();
  assert.deepEqual(t.closes, ['card', 'search']);
  assert.equal(t.history.backs, 0);
});

test('a forward pop closes what the target does not have, and reopens nothing', () => {
  const t = harness({ card: true });
  t.set('card', true); // push an entry
  t.history.settle(); // back to the page entry
  t.closes.length = 0;
  t.history.fire({ state: { [OVERLAYS_STATE]: { mode: false, key: false, search: true, card: false } } });
  assert.deepEqual(t.closes, []);
  assert.equal(t.now.search, false, 'a forward pop never opens the search by itself');
});

test('something opened while our own Back is in flight stays open, on its own entry', () => {
  const t = harness();
  t.set('search', true);
  t.set('search', false); // asks for a Back (not settled yet)
  assert.equal(t.history.backs, 1);
  t.set('card', true); // the search's result opens before the Back lands
  t.history.settle();
  assert.equal(t.now.card, true, 'the card is not closed under the rider');
  assert.equal(t.history.index, 1, 'and it keeps an entry of its own');
  t.set('card', false);
  t.history.settle();
  assert.equal(t.history.index, 0);
});

test('a reload with a kept entry and nothing open does not send the page Back', () => {
  const history = fakeHistory({ [OVERLAYS_STATE]: { mode: false, key: false, search: false, card: true } });
  const h = createOverlayHistory({ snapshot: () => ({ mode: false, key: false, search: false, card: false }), order: ['mode', 'key', 'search', 'card'], close() {}, history, location, listen: (fn) => { history.fire = fn; } });
  h.sync();
  assert.equal(history.backs, 0);
});

test('nothing open, nothing pushed', () => {
  const t = harness();
  t.sync();
  assert.equal(t.history.length, 1);
  assert.equal(t.history.backs, 0);
});

test('the entry keeps the URL and any other state the page put on it', () => {
  const t = harness();
  t.set('key', true);
  t.history.replaceState({ ...t.history.state, other: 1 });
  t.set('search', true); // rewrites the same entry
  assert.equal(t.history.state.other, 1);
  assert.deepEqual(t.history.state[OVERLAYS_STATE], { mode: false, key: true, search: true, card: false });
  assert.equal(t.history.entries.at(-1).url, location.href, 'the entry keeps the page\'s own address');
});
