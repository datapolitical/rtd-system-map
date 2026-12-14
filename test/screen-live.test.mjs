// The Live pixel checks' pure parts: where an alert mark should be, and what ink on the screen means
// (qa/screen/live.mjs). Synthetic images, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alertExpected, judgeLive } from '../qa/screen/live.mjs';
import { makeImage, setPx } from '../qa/screen/pixels.mjs';

const DPR = 3, W = 402, H = 654;

/** A black image with a filled css-px rectangle (the stand-in for a mark's ink). */
function mark(rects) {
  const img = makeImage(W * DPR, H * DPR, [0, 0, 0]);
  for (const [x, y, w, h, rgb = [255, 255, 255]] of rects) {
    for (let j = 0; j < h * DPR; j++) for (let i = 0; i < w * DPR; i++) setPx(img, Math.round(x * DPR) + i, Math.round(y * DPR) + j, rgb);
  }
  return img;
}

/** A relay vehicle row, in VEHICLE_COLUMNS order. */
const row = (id, bearing = 90) => [id, '15', 't1', 1, -104.99, 39.75, bearing, Math.floor(Date.now() / 1000), 1, 's1', 0, 1];

/** What the page drew: one vehicle from the relay, one closed alert at (50, 50) placed up-right. */
const drawn = () => ({
  source: {
    vehicles: [{ props: { id: 'A1' }, at: [100, 100] }],
    alerts: [{ props: { kind: 'closed', stop: '77', off: [10, -10] }, at: [50, 50] }],
    go: [],
  },
  layers: { 'live-bus-tips': [{ props: { id: 'A1', bearing: 90 }, at: [100, 100] }] },
});

/** Everything drawn right: the vehicle's capsule at (100, 100), its pointer east, the alert mark up-right of (50, 50). */
const base = () => {
  const at = [50 + 10 * 0.72 * 0.62, 50 - 10 * 0.72 * 0.62];
  return { L: mark([[97, 97, 6, 6]]), P: mark([[110, 99, 4, 3]]), Z: mark([[at[0] - 2, at[1] - 2, 4, 4]]), C: mark([]) };
};
const judge = ({ zoom = 14, feed = [row('A1')], d = drawn(), ...over }) => {
  const imgs = { ...base(), ...over };
  return judgeLive({ feed: { vehicles: { list: feed } }, drawn: d, atOf: new Map(feed.map((r) => [r[0], [100, 100]])), ...imgs, classes: over.classes ?? {}, zoom, theme: 'dark', mode: 'live', view: 'test' });
};

test('an alert mark is expected at its point plus the offset the page chose, scaled to the icon size', () => {
  assert.equal(alertExpected({ props: { kind: 'closed' }, at: [50, 50] }, 12), null, 'below the cap zoom the size is not the cap: not judged');
  const at = alertExpected({ props: { kind: 'route', off: [0, 0] }, at: [50, 50] }, 14);
  assert.deepEqual(at, [50, 50]);
  const closed = alertExpected({ props: { kind: 'closed', off: [10, -10] }, at: [50, 50] }, 15);
  assert.deepEqual(closed.map((v) => Math.round(v * 10) / 10), [54.5, 45.5], 'closed marks sit up-right, at 0.72 x the cap');
  const text = alertExpected({ props: { kind: 'closed', off: '[20,-20]' }, at: [50, 50] }, 14);
  assert.deepEqual(text.map((v) => Math.round(v * 10) / 10), [58.9, 41.1], 'a stringified offset is read as the array it is');
});

test('a vehicle drawn where the feed reports it is clean', () => {
  const j = judge({});
  assert.deepEqual(j.findings, []);
  assert.equal(j.vehicles, 1);
});

test('a vehicle the feed reports but nothing draws is a fault', () => {
  const j = judge({ L: mark([]) });
  assert.deepEqual(j.findings.map((f) => f.kind), ['live-vehicle-off']);
  assert.match(j.findings[0].text, /A1/);
});

test('a vehicle drawn away from its reported position is a fault', () => {
  const j = judge({ L: mark([[127, 97, 6, 6]]) });
  const kinds = j.findings.map((f) => f.kind).sort();
  assert.deepEqual(kinds, ['live-vehicle-extra', 'live-vehicle-off'], 'the ink is unexplained and the vehicle has none');
  assert.ok(j.findings.some((f) => f.kind === 'live-vehicle-off'));
  assert.ok(j.findings.some((f) => f.kind === 'live-vehicle-extra' && Math.abs(f.measure.nearest - 30) < 3));
});

test('a pointer on the vehicle bearing is clean; one on the other side is a fault', () => {
  // The pointer's ink sits past the capsule on the bearing: east for 90 degrees.
  assert.deepEqual(judge({}).findings, []);
  const wrong = judge({ P: mark([[86, 99, 4, 3]]) });
  assert.deepEqual(wrong.findings.map((f) => f.kind), ['live-heading-off']);
  assert.ok(wrong.findings[0].measure.diff > 150);
});

test('a vehicle with a bearing but no pointer ink is a fault', () => {
  const j = judge({ P: mark([]) });
  assert.deepEqual(j.findings.map((f) => f.kind), ['live-heading-off']);
});

test('an alert mark at its place is clean; a moved one is a fault', () => {
  const at = [50 + 10 * 0.72 * 0.62, 50 - 10 * 0.72 * 0.62];
  assert.deepEqual(judge({}).findings, []);
  const moved = judge({ Z: mark([[at[0] + 20, at[1] - 2, 4, 4]]) });
  assert.deepEqual(moved.findings.map((f) => f.kind), ['live-alert-off']);
});

test('an alert mark over a station name is a dominates fault', () => {
  // A name class drawn as flat red in C, with an alert mark over it in Z.
  const C = mark([[200, 200, 30, 14, [255, 0, 0]]]); // a name's glyph pixels, in its class's flat colour
  const at = [50 + 10 * 0.72 * 0.62, 50 - 10 * 0.72 * 0.62];
  const clean = judge({ Z: mark([[at[0] - 4, at[1] - 4, 8, 8]]), C, classes: { name: { colour: [255, 0, 0] } } });
  assert.deepEqual(clean.findings, [], 'the Z mark is away from the name');
  const over = judge({ Z: mark([[198, 198, 34, 18]]), C, classes: { name: { colour: [255, 0, 0] } } }); // the alert mark over it
  assert.ok(over.findings.some((f) => f.kind === 'live-dominates'));
  assert.equal(over.findings.find((f) => f.kind === 'live-dominates').measure.share, 1);
});

test('a name painted over a vehicle is readable; A vs B tells that from a vehicle painted over it (#622)', () => {
  const feed = [row('A1')];
  const d = { source: { vehicles: [{ props: { id: 'A1' }, at: [200, 200] }], alerts: [], go: [] }, layers: {} };
  const C = mark([[185, 193, 30, 14, [255, 0, 0]]]);
  const L = mark([[197, 197, 6, 6]]); // the vehicle's body at the same place as the name
  const judgeAt = (A, B) => judgeLive({ feed: { vehicles: { list: feed } }, drawn: d, atOf: new Map([['A1', [200, 200]]]),
    L, P: mark([]), Z: mark([]), C, A, B, classes: { name: { colour: [255, 0, 0] } }, zoom: 12, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(judgeAt(mark([[197, 197, 6, 6], [185, 193, 30, 14, [255, 0, 0]]]), mark([[197, 197, 6, 6]])).findings, [],
    'the name changes the screen, so it is on top and readable');
  const hidden = judgeAt(mark([[197, 197, 6, 6]]), mark([[197, 197, 6, 6]]));
  assert.ok(hidden.findings.some((f) => f.kind === 'live-dominates'), 'the screen is the same with labels off: the vehicle covers the name');
});

test('a mark at the screen edge is not judged: it may be clipped', () => {
  const feed = [row('A1')];
  const d = { ...drawn(), layers: {} };
  const j = judgeLive({ feed: { vehicles: { list: feed } }, drawn: d, atOf: new Map([['A1', [8, 100]]]), L: mark([]), P: mark([]), Z: base().Z, C: mark([]), classes: {}, zoom: 14, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(j.findings, [], 'a vehicle 8 px from the edge is outside what the screen can show whole');
});
