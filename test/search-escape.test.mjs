// Issue #976: in Go the search opens to the full field while it has the focus.
// Escape closes the result list, then empties the box; once there is nothing
// left for the box to do, Go must fold the field back to its round button
// (the `dismiss` hook) instead of leaving it expanded until Tab moves away.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initSearch } from '../public/js/search/box.js';

// The smallest page the search box reads: the six nodes it looks up in #finder.
function page() {
  const listen = (target) => (k, f) => { (target[k] ??= []).push(f); };
  const classes = new Set();
  const attrs = {};
  const input = {
    value: '',
    setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; },
  };
  input.addEventListener = listen(input);
  const clear = { hidden: true, addEventListener: listen({}) };
  const pop = { hidden: true };
  const listbox = { hidden: true, innerHTML: '', querySelectorAll: () => [], addEventListener: listen({}) };
  const empty = { hidden: true, textContent: '' };
  const live = { textContent: '' };
  const root = {
    querySelector: (sel) => ({ input, '.clear': clear, '.pop': pop, '[role="listbox"]': listbox, '.empty': empty, '[role="status"]': live })[sel],
    addEventListener: listen({}),
    classList: { toggle: (c, value) => (value ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
  };
  globalThis.document = { activeElement: null };
  globalThis.addEventListener = () => {};
  return { input, pop, root };
}

test('Escape in Go search folds the field away once the list and the text are gone', () => {
  const { input, pop, root } = page();
  let dismissed = 0, stopped = 0;
  initSearch({ root, open() {}, dismiss: () => { dismissed++; } });
  const press = () => input.keydown[0]({ key: 'Escape', stopPropagation: () => { stopped++; } });
  pop.hidden = false; // the result list is open
  press();
  assert.equal(pop.hidden, true, 'the first Escape closes the list');
  assert.equal(dismissed, 0, 'and leaves the field open');
  input.value = 'Union'; // a query, list closed
  press();
  assert.equal(input.value, '', 'the second Escape empties the box');
  assert.equal(dismissed, 1, 'and folds the Go field back to its button');
  press();
  assert.equal(dismissed, 2, 'an Escape with nothing left still asks Go to dismiss');
  assert.equal(stopped, 2, 'only the Escapes that acted on the box stop the page from also acting');
});

test('the page hands the search Go\'s dismiss, so the box can fold the field (#976)', () => {
  const main = fs.readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  assert.match(main, /initSearch\(\{ root: finder, open: goTo, dismiss: \(\) => goView\?\.dismissSearch\(\), onOpenChange: syncOverlays \}\)/);
});
