// The Live pixel checks' pure parts: where an alert mark should be, and what ink on the screen means
// (qa/screen/live.mjs). Synthetic images, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alertExpected, judgeLive, loadRecordedFeed, VIEWPORT } from '../qa/screen/live.mjs';
import { makeImage, setPx } from '../qa/screen/pixels.mjs';

const DPR = VIEWPORT.dpr, W = VIEWPORT.w, H = VIEWPORT.h;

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

test('a name painted over an alert mark is readable; an alert painted over it is a fault', () => {
  const C = mark([[185, 193, 30, 14, [255, 0, 0]]]);
  const Z = mark([[188, 195, 24, 10]]);
  const judgeAt = (A, B) => judgeLive({ feed: { vehicles: { list: [] } }, drawn: { source: { vehicles: [], alerts: [], go: [] }, layers: {} },
    atOf: new Map(), L: mark([]), P: mark([]), Z, C, A, B, classes: { name: { colour: [255, 0, 0] } }, zoom: 10, theme: 'light', mode: 'live', view: 'test' });
  assert.deepEqual(judgeAt(mark([[188, 195, 24, 10], [185, 193, 30, 14, [255, 0, 0]]]), Z).findings, [],
    'the name changes the screen over the alert mark, so it is on top and readable');
  const hidden = judgeAt(Z, Z);
  assert.ok(hidden.findings.some((f) => f.kind === 'live-dominates'), 'the screen is the same with labels off: the alert covers the name');
});

test('a name painted over a vehicle is readable; A vs B tells that from a vehicle painted over it (#622)', () => {
  const feed = [row('A1')];
  const d = { source: { vehicles: [{ props: { id: 'A1' }, at: [200, 200] }], alerts: [], go: [] }, layers: {} };
  const C = mark([[185, 193, 30, 14, [255, 0, 0]]]);
  const L = mark([[188, 195, 24, 10]]); // the vehicle's body under the name's letters
  const judgeAt = (A, B) => judgeLive({ feed: { vehicles: { list: feed } }, drawn: d, atOf: new Map([['A1', [200, 200]]]),
    L, P: mark([]), Z: mark([]), C, A, B, classes: { name: { colour: [255, 0, 0] } }, zoom: 12, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(judgeAt(mark([[188, 195, 24, 10], [185, 193, 30, 14, [255, 0, 0]]]), L).findings, [],
    'the name changes the screen, so it is on top and readable');
  const hidden = judgeAt(L, L);
  assert.ok(hidden.findings.some((f) => f.kind === 'live-dominates'), 'the screen is the same with labels off: the vehicle covers the name');
});

test('a mark at the screen edge is not judged: it may be clipped', () => {
  const feed = [row('A1')];
  const d = { ...drawn(), layers: {} };
  const j = judgeLive({ feed: { vehicles: { list: feed } }, drawn: d, atOf: new Map([['A1', [8, 100]]]), L: mark([]), P: mark([]), Z: base().Z, C: mark([]), classes: {}, zoom: 14, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(j.findings, [], 'a vehicle 8 px from the edge is outside what the screen can show whole');
});

test('the arrow follows the reported next stop, not the feed bearing (#524)', () => {
  const feed = [row('A1', 0)]; // the feed says due north
  const drawn = { source: { vehicles: [{ props: { id: 'A1' }, at: [100, 100] }], alerts: [], go: [] },
    layers: { 'live-bus-tips': [{ props: { id: 'A1', bearing: 0, headingKnown: true }, at: [100, 100] }] } };
  const judgeNext = (P) => judgeLive({ feed: { vehicles: { list: feed } }, drawn, atOf: new Map([['A1', [100, 100]]]),
    nextOf: new Map([['A1', [100, 130]]]), L: mark([[97, 97, 6, 6]]), P, Z: mark([]), C: mark([]), classes: {},
    zoom: 16, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(judgeNext(mark([[99, 112, 3, 4]])).findings, [], 'the pointer is south, toward the next stop');
  const wrong = judgeNext(mark([[99, 84, 3, 4]]));
  assert.deepEqual(wrong.findings.map((f) => f.kind), ['live-heading-off'], 'the pointer is north: on the feed bearing, not the next stop');
  assert.equal(wrong.findings[0].measure.basis, 'next stop');
  assert.ok(wrong.findings[0].measure.diff > 150);
});

test('the committed feed is a labelled recording of real RTD positions and alerts', async () => {
  const doc = await loadRecordedFeed();
  assert.equal(doc.recorded, true);
  assert.match(doc.label, /Recorded real RTD/);
  assert.equal(doc.snapshot.kind, 'snapshot');
  assert.ok(doc.snapshot.vehicles.list.length >= 1);
  assert.ok(doc.snapshot.alerts.list.length >= 1);
  for (const r of doc.snapshot.vehicles.list) {
    assert.ok(Number.isFinite(r[4]) && Math.abs(r[4]) <= 180 && Number.isFinite(r[5]) && Math.abs(r[5]) <= 90, `vehicle ${r[0]} has a real position`);
    assert.ok(r[7] > 0, `vehicle ${r[0]} has a report time`);
  }
  assert.ok(Object.keys(doc.nextStops).length >= 1, 'at least one reported next stop is recorded from RTD’s stops file');
});

test('a pointer layer copied onto a numbered drawing is still judged', () => {
  const feed = [row('A1', 90)];
  const d = drawn();
  d.layers = { 'live-bus-tips-4': d.layers['live-bus-tips'] }; // the drawing copies suffix the layer id
  const at = new Map([['A1', [100, 100]]]);
  const clean = judgeLive({ feed: { vehicles: { list: feed } }, drawn: d, atOf: at, L: base().L, P: base().P, Z: base().Z, C: mark([]), classes: {}, zoom: 14, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(clean.findings, [], 'the east pointer on the east bearing is clean');
  const wrong = judgeLive({ feed: { vehicles: { list: feed } }, drawn: d, atOf: at, L: base().L, P: mark([[86, 99, 4, 3]]), Z: base().Z, C: mark([]), classes: {}, zoom: 14, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(wrong.findings.map((f) => f.kind), ['live-heading-off'], 'a west pointer is found on the copied layer');
});

test('an alert the page withheld for want of a clear spot is not judged (#591 real feed)', () => {
  // Route 8 on the real feed at z14 downtown: live-places.js sets hide:true when no offset clears
  // every name, and live.js shown() filters it out. The detector judged the empty spot a fault.
  const d = drawn();
  d.source.alerts = [{ props: { kind: 'route', route: '8', off: [0, 0], hide: true }, at: [50, 50] }];
  const j = judgeLive({ feed: { vehicles: { list: [row('A1')] } }, drawn: d, atOf: new Map([['A1', [100, 100]]]),
    L: mark([[97, 97, 6, 6]]), P: mark([[110, 99, 4, 3]]), Z: mark([]), C: mark([]), classes: {},
    zoom: 14, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(j.findings, [], 'a hidden alert has no mark to place');
});

test('two vehicles merged into one ink blob are not judged by its centroid (#591 real feed)', () => {
  // Downtown at z12 on the real feed: capsules touch and merge; the merged centroid sits ~10 px
  // from each centre, which the detector read as both vehicles drawn in the wrong place.
  const feed = [row('A1'), row('A2')];
  const d = { source: { vehicles: [{ props: { id: 'A1' }, at: [100, 100] }, { props: { id: 'A2' }, at: [120, 100] }], alerts: [], go: [] }, layers: {} };
  const j = judgeLive({ feed: { vehicles: { list: feed } }, drawn: d, atOf: new Map([['A1', [100, 100]], ['A2', [120, 100]]]),
    L: mark([[97, 97, 26, 6]]), P: mark([]), Z: mark([]), C: mark([]), classes: {},
    zoom: 12, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(j.findings, [], 'one touching blob covering both centres says neither is displaced');
});

test('a pointer blob equidistant from two vehicles is not attributed to either (#591 real feed)', () => {
  // Two eastbound tips merged into one blob between the vehicles: the western vehicle reads the
  // blob as its east pointer, the eastern as a west pointer 180 degrees off its bearing.
  const feed = [row('A1', 90), row('A2', 90)];
  const d = { source: { vehicles: [{ props: { id: 'A1' }, at: [100, 100] }, { props: { id: 'A2' }, at: [120, 100] }], alerts: [], go: [] },
    layers: { 'live-bus-tips': [{ props: { id: 'A1', bearing: 90, headingKnown: true }, at: [100, 100] }, { props: { id: 'A2', bearing: 90, headingKnown: true }, at: [120, 100] }] } };
  const j = judgeLive({ feed: { vehicles: { list: feed } }, drawn: d, atOf: new Map([['A1', [100, 100]], ['A2', [120, 100]]]),
    L: mark([[97, 97, 6, 6], [117, 97, 6, 6]]), P: mark([[107, 99, 6, 3]]), Z: mark([]), C: mark([]), classes: {},
    zoom: 12, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(j.findings, [], 'a merged tip between two vehicles belongs to neither on pixels alone');
});

test('a neighbour tip landing on a vehicle does not condemn its heading when its own tip is on bearing (#591 residual)', () => {
  // Union Station pile, real feed (probe 2026-12-14): vehicles sit 8-20 px apart and a tip sits
  // ~13 px from its owner, so a south-east neighbour heading north-west puts its tip right on this
  // vehicle's centre — nearer the centre than this vehicle's own tip. The old rule judged the
  // nearest blob to the centre and read a 160-degree heading fault; the vehicle's own tip is
  // drawn on its bearing, one blob over.
  const feed = [row('A1', 316), row('A2', 316)];
  const d = { source: { vehicles: [{ props: { id: 'A1' }, at: [100, 100] }, { props: { id: 'A2' }, at: [110, 110] }], alerts: [], go: [] },
    layers: { 'live-bus-tips': [{ props: { id: 'A1', bearing: 316, headingKnown: true }, at: [100, 100] }, { props: { id: 'A2', bearing: 316, headingKnown: true }, at: [110, 110] }] } };
  // A1's own tip north-west of it; A2's tip north-west of A2, on A1's centre.
  const P = mark([[89, 89, 4, 3], [99, 99, 4, 3]]);
  const j = judgeLive({ feed: { vehicles: { list: feed } }, drawn: d, atOf: new Map([['A1', [100, 100]], ['A2', [110, 110]]]),
    L: mark([[97, 97, 3, 3], [107, 107, 3, 3]]), P, Z: mark([]), C: mark([]), classes: {},
    zoom: 14, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(j.findings, [], 'each tip sits on its own bearing; the blob on a centre is the neighbour\'s');
});

test('a merged tip blob covering the expected tip place stands down (#591 residual)', () => {
  // z10 Union Station stack, real feed: three tips merge into one blob whose box covers all three
  // expected tip places; its centroid sits 50+ degrees off each bearing. Pixels cannot attribute
  // the merged ink, so neither vehicle is judged — but a flipped tip on an empty expected place
  // (next test) still is.
  const feed = [row('A1', 276), row('A2', 341)];
  const d = { source: { vehicles: [{ props: { id: 'A1' }, at: [100, 100] }, { props: { id: 'A2' }, at: [104, 104] }], alerts: [], go: [] },
    layers: { 'live-train-tips': [{ props: { id: 'A1', bearing: 276, headingKnown: true }, at: [100, 100] }, { props: { id: 'A2', bearing: 341, headingKnown: true }, at: [104, 104] }] } };
  const j = judgeLive({ feed: { vehicles: { list: feed } }, drawn: d, atOf: new Map([['A1', [100, 100]], ['A2', [104, 104]]]),
    L: mark([[98, 98, 8, 8]]), P: mark([[85, 85, 24, 20]]), Z: mark([]), C: mark([]), classes: {},
    zoom: 10, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(j.findings, [], 'the merged blob covers both expected tip places: not attributable');
});

test('a flipped tip is still a fault when a neighbour tip sits on the centre (#591 residual)', () => {
  // The guard above must not blind the check: A1's tip is drawn west while its bearing is east,
  // and no tip ink covers its expected place east. A2's tip north of A2 lands on A1's centre.
  // The fault is A1's west blob (268 deg), not the neighbour blob the old nearest rule blamed.
  const feed = [row('A1', 90), row('A2', 0)];
  const d = { source: { vehicles: [{ props: { id: 'A1' }, at: [100, 100] }, { props: { id: 'A2' }, at: [100, 112] }], alerts: [], go: [] },
    layers: { 'live-bus-tips': [{ props: { id: 'A1', bearing: 90, headingKnown: true }, at: [100, 100] }, { props: { id: 'A2', bearing: 0, headingKnown: true }, at: [100, 112] }] } };
  const j = judgeLive({ feed: { vehicles: { list: feed } }, drawn: d, atOf: new Map([['A1', [100, 100]], ['A2', [100, 112]]]),
    L: mark([[97, 97, 3, 3], [97, 109, 3, 3]]), P: mark([[86, 99, 4, 3], [98, 98, 4, 3]]), Z: mark([]), C: mark([]), classes: {},
    zoom: 14, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(j.findings.map((f) => f.kind), ['live-heading-off']);
  assert.match(j.findings[0].target, /A1/);
  assert.ok(j.findings[0].measure.diff > 150, `the west blob, ${j.findings[0].text}`);
});

test('a vehicle missing from the drawing is a fault when its id is known from the clean reference (#591 plants)', () => {
  // The plants run judges planted ink against the clean drawn reference: a hidden vehicle is
  // absent from the planted source but still a known id, so the absence is reported.
  const d = { source: { vehicles: [], alerts: [], go: [] }, layers: {} };
  const j = judgeLive({ feed: { vehicles: { list: [row('A1')] } }, drawn: d, atOf: new Map([['A1', [100, 100]]]), knownIds: new Set(['A1']),
    L: mark([]), P: mark([]), Z: mark([]), C: mark([]), classes: {}, zoom: 14, theme: 'dark', mode: 'live', view: 'test' });
  assert.deepEqual(j.findings.map((f) => f.kind), ['live-vehicle-off']);
});

test('a label dropped by another label or badge is not blamed on Live ink', () => {
  const C = mark([[200, 200, 30, 14, [255, 0, 0]]]);
  const flat = mark([[200, 200, 30, 14, [255, 0, 0]]]);
  const j = judgeLive({ feed: { vehicles: { list: [] } }, drawn: { source: { vehicles: [], alerts: [], go: [] }, layers: {} },
    atOf: new Map(), L: mark([]), P: mark([]), Z: mark([]), C, A: flat, B: flat, // the label is in neither screen: dropped
    classes: { name: { colour: [255, 0, 0] } }, zoom: 10, theme: 'light', mode: 'live', view: 'test' });
  assert.deepEqual(j.findings, [], 'no live ink is under it');
});
