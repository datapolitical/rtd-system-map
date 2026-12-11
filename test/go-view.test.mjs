import test from 'node:test';
import assert from 'node:assert/strict';
import { initGo } from '../public/js/go-view.js';

const rig = (loadStops) => {
  const calls = [];
  const el = () => ({ hidden: true, textContent: '', replaceChildren() {}, classList: { add() {}, remove() {} } });
  const els = { root: { style: { removeProperty() {}, setProperty() {} }, classList: { add: (c) => calls.push(`root+${c}`), remove: (c) => calls.push(`root-${c}`) } }, line: el(), chips: el(), strip: el() };
  const map = { getZoom: () => 15, getCenter: () => ({ toArray: () => [-105, 39.7] }), on: (n) => calls.push(`on:${n}`), off: (n) => calls.push(`off:${n}`), easeTo() {}, setPadding() {}, getContainer: () => ({ getBoundingClientRect: () => ({ top: 0, bottom: 667, height: 667 }) }), project: () => ({ x: 0, y: 0 }) };
  const live = { go: { fade: (v) => calls.push(`fade:${v}`), clear: () => calls.push('clear'), draw() {}, vehicles: () => [], alerts: () => [] } };
  const locate = { active: false, lastCentre: null, denied: false, start: () => calls.push('locate') };
  const liveCode = { watcher: () => { calls.push('watcher'); return { watch() {}, state: () => null }; }, fresh: () => false, liveFor: () => null };
  const go = initGo({ map, live, locate, loadStops, loadDepartures: async () => ({ code: {}, source: {} }), liveCode, streamUrl: 'wss://x/', els });
  return { go, calls, els };
};

test('leaving Go while the stop list loads leaves nothing running', async () => {
  let release;
  const { go, calls } = rig(() => new Promise((r) => { release = r; }));
  const entering = go.enter();
  go.exit();
  release({ features: [] });
  await entering;
  assert.equal(go.on, false);
  assert.ok(!calls.includes('watcher') && !calls.includes('fade:true') && !calls.includes('on:moveend'), calls.join());
});

test('a failed stop list leaves Go off so tapping Go again retries', async () => {
  let n = 0;
  const { go, els } = rig(async () => { if (n++ === 0) throw new Error('down'); return { features: [] }; });
  await go.enter();
  assert.equal(go.on, false);
  assert.match(els.line.textContent, /Tap Go to try again/);
  await go.enter();
  assert.equal(go.on, true);
  go.exit();
});
