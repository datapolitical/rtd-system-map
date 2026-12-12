import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// #417: the worker must be registered when the opening sheet has drawn, not after the 5 s settle,
// or a visit shorter than that leaves no worker and its return visit is not served from saved copies.
const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
const a = main.indexOf('const registered');
const b = main.indexOf("if ('serviceWorker' in navigator) {\n  whenSettled");

function run({ ready }) {
  assert.ok(a > 0 && b > a, 'registration block exists in main.js');
  const calls = [];
  const listeners = {};
  const window = {
    sheetsReady: ready,
    addEventListener: (type, fn) => { listeners[type] = fn; },
    requestIdleCallback: (fn) => fn(),
  };
  const navigator = { serviceWorker: { register: async (url, opts) => { calls.push([String(url), opts.scope]); return {}; } } };
  const ctx = { window, navigator, requestAnimationFrame: (f) => f(), requestIdleCallback: window.requestIdleCallback, setTimeout, URL, import: undefined };
  vm.runInNewContext(`var __r; ${main.slice(a, b).replace('import.meta.url', "'https://map.test/js/sheets/main.js'").replaceAll('import.meta.url', "'https://map.test/js/sheets/main.js'")}; __r = registered;`, ctx);
  return { calls, listeners, registered: ctx.__r };
}

test('the worker is registered at the first drawn sheet, with no reader touch and no settle wait', async () => {
  const { calls, listeners, registered } = run({ ready: false });
  assert.equal(calls.length, 0, 'not before the sheet has drawn');
  listeners.sheetsready();
  await registered;
  assert.equal(calls.length, 1);
  assert.match(calls[0][0], /\/sw\.js$/);
});

test('a page whose sheet already drew registers at once', async () => {
  const { calls, registered } = run({ ready: true });
  await registered;
  assert.equal(calls.length, 1);
});

test('saving for offline starts at idle, not behind the reader settling (#417)', () => {
  const block = main.slice(main.indexOf('const afterIdle'), main.indexOf('// --- The stop groups'));
  assert.match(block, /afterIdle\(async/);
  assert.doesNotMatch(block, /whenSettled\(async/);
  assert.match(block, /sheetsidle/);
});
