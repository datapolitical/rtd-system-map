import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../qa/screen/config.mjs';
import { DRAWINGS, LETTER_FADE, fadeLetterLayer } from '../public/js/sheets/style.js';
import { detectAll } from '../qa/screen/detect/index.mjs';
import { labelCovered, level } from '../qa/screen/detect/label-covered.mjs';
import { labelFaint } from '../qa/screen/detect/label-faint.mjs';
import { labelUnderControl } from '../qa/screen/detect/label-under-control.mjs';
import { labelCut } from '../qa/screen/detect/label-cut.mjs';
import { labelFar } from '../qa/screen/detect/label-far.mjs';
import { labelOverlap } from '../qa/screen/detect/label-overlap.mjs';
import { labelJump } from '../qa/screen/detect/label-jump.mjs';
import { nameMissing, planIndex, stationIndex } from '../qa/screen/detect/name-missing.mjs';
import { namesUneven } from '../qa/screen/detect/names-uneven.mjs';
import { chromeFaint, chromeCovers, coveredShare } from '../qa/screen/detect/chrome.mjs';
import { merge, compare, cutCounts, badness } from '../qa/screen/collect.mjs';
import { scorePins, scorePlants, targetHit } from '../qa/screen/score.mjs';

const lab = (o = {}) => ({ key: `name|${o.text ?? 'A'}|0,0`, cls: 'name', text: 'Somewhere', id: 1, box: [100, 200, 50, 9], px: 400, ink: 1, covered: 0, coveredPx: 0, faint: 0, hidden: 0, under: [], cut: null, overlaps: [], stable: true, mark: null, ...o });
const rec = (labels = [], o = {}) => ({ id: 'v1', set: 'grid', theme: 'dark', viewport: 'phone-bars', size: { w: 402, h: 700, dpr: 3 }, camera: { requested: { zoom: 10, lat: 39.7, lon: -105 }, actual: { zoom: 10, lat: 39.7, lon: -105 } }, drawing: 1, controls: [], marks: [], labels, ...o });
const cfg = { ...CONFIG, plan: { 1: new Set([7]) }, stations: { 7: { name: 'Seven', end: false, hub: false, lines: 'A' }, 8: { name: 'Eight', end: true, hub: false, lines: 'A' }, 9: { name: 'Nine', end: false, hub: false, lines: 'A' } } };

test('label-covered: clean name raises nothing; struck and lost levels; short names need more', () => {
  assert.equal(labelCovered([rec([lab()])], cfg).length, 0);
  assert.equal(labelCovered([rec([lab({ coveredPx: 0.07, covered: 0.2 })])], cfg)[0].level, 'struck');
  assert.equal(labelCovered([rec([lab({ coveredPx: 0.25, covered: 0.7 })])], cfg)[0].level, 'lost', 'the owner-judged level: RidgeGate at 0.243 cannot be read on a phone');
  assert.equal(labelCovered([rec([lab({ coveredPx: 0.25, covered: 0.7 })])], cfg)[0].severity, 'fault', 'lost is a fault');
  assert.equal(labelCovered([rec([lab({ coveredPx: 0.07, covered: 0.2 })])], cfg)[0].severity, 'note', 'struck reads: a note');
  const lost = labelCovered([rec([lab({ coveredPx: 0.6, covered: 0.9 })])], cfg)[0];
  assert.equal(lost.level, 'lost'); assert.equal(lost.severity, 'fault');
  assert.equal(level(lab({ text: 'Union Stn', coveredPx: 0.335, covered: 1 }), cfg.covered), 'struck', 'short names read from fewer letters');
  assert.equal(level(lab({ text: 'Union Stn', coveredPx: 0.5, covered: 1 }), cfg.covered), 'lost');
  assert.equal(level(lab({ text: 'Union Stn', coveredPx: 0.38, covered: 1 }), cfg.covered), 'struck');
  assert.equal(labelCovered([rec([lab({ coveredPx: 0.3, covered: 1, stable: false })])], cfg).length, 0, 'unstable labels are left out');
  const f = labelCovered([rec([lab({ cls: 'place', coveredPx: 0.3, covered: 1 })])], cfg)[0];
  assert.equal(f.severity, 'note', 'basemap names are notes');
  assert.match(f.key, /^label-covered\|1\|/);
});

// The page crossfades lettering at a drawing edge (#331), so a picture taken in that window blends two
// drawings: the text is partly transparent and the pixel measure reads "covered" whether or not anything
// paints over it. This pins the sample to a settled zoom (#846's rule for the steady checks): the control
// shows z12.85 is mid-fade (letter chip 0.65) while z12.5 is settled (1), and the detector must judge only
// the settled one. It is the pin-p06-12.85 light groups of the -819 adjudication: N/W/E read coveredPx
// 0.66-0.70 at 12.85 and covered 0, ink 1 at 12.5.
const opacityAt = (expr, z) => {
  const stops = expr.slice(3); // ['interpolate', ['linear'], ['zoom'], z0, v0, z1, v1, ...]
  if (z <= stops[0]) return stops[1];
  for (let i = 2; i < stops.length; i += 2) {
    if (z <= stops[i]) return stops[i - 1] + ((stops[i + 1] - stops[i - 1]) * (z - stops[i - 2])) / (stops[i] - stops[i - 2]);
  }
  return stops.at(-1);
};
const chipOpacity = (i, z) => opacityAt(fadeLetterLayer({ id: `letter-chip-${DRAWINGS[i].id}`, paint: {} }, DRAWINGS[i], DRAWINGS[i - 1], DRAWINGS[i + 1]).paint['icon-opacity'], z);

test('label-covered: a name is judged at a settled zoom, never inside a drawing crossfade', () => {
  const drawings = DRAWINGS.map((d) => d.zoom);
  const crossfade = { drawings, fade: LETTER_FADE };
  const d2 = DRAWINGS.findIndex((d) => d.zoom === 12); // drawing 2, whose band the pin's z12.85 sits in
  // The control: the raw z12.85 sample is inside drawing 2's crossfade, so this is not a test that can only pass.
  assert.ok(Math.abs(chipOpacity(d2, 12.85) - 0.65) < 1e-9, `z12.85 is mid-fade (chip ${chipOpacity(d2, 12.85)})`);
  assert.equal(chipOpacity(d2, 12.5), 1, 'z12.5 is the settled edge');
  const at = (z) => rec([lab({ cls: 'letter', text: 'N', coveredPx: 0.66, covered: 1, coveredBy: { rail: 0.9, other: 0.1 } })], { camera: { requested: { zoom: z, lat: 39.7, lon: -105 }, actual: { zoom: z, lat: 39.7, lon: -105 } } });
  assert.equal(labelCovered([at(12.85)], { ...cfg, crossfade }).length, 0, 'the blended sample is not evidence');
  assert.equal(labelCovered([at(12.5)], { ...cfg, crossfade }).length, 1, 'the settled sample still judges the same name');
});

test('label-covered: false positive when label layer painted nothing (text is null)', () => {
  // Base-map text attached as 'name' but label layer painted nothing -> no finding
  const baseMapText = rec([lab({ cls: 'name', text: null, coveredPx: 0.8, covered: 1, coveredBy: { street: 0.9, other: 0.1 } })]);
  assert.equal(labelCovered([baseMapText], cfg).length, 0, 'no finding when label layer painted nothing');
  // Same with empty string
  const emptyText = rec([lab({ cls: 'name', text: '', coveredPx: 0.8, covered: 1, coveredBy: { street: 0.9, other: 0.1 } })]);
  assert.equal(labelCovered([emptyText], cfg).length, 0, 'no finding when label text is empty string');
  // But a real label with text should still be caught
  const realLabel = rec([lab({ cls: 'name', text: 'Somewhere', coveredPx: 0.8, covered: 1, coveredBy: { street: 0.9, other: 0.1 } })]);
  assert.equal(labelCovered([realLabel], cfg).length, 1, 'real label with text is caught');
  assert.equal(labelCovered([realLabel], cfg)[0].level, 'lost');
});

test('label-covered: a name the page leaves off whole at the screen edge is not covered', () => {
  // #1173: Jefferson CO Govt-Golden at z8.9 stands left of its station with its box past the
  // left edge. The page keeps a name whole on the screen or leaves it off (main.js,
  // namesOffChrome), so the rider picture shows no text there; the C pass still draws it and
  // the missing glyphs read as 100% covered. The edge is label-cut's finding, not this one's.
  const atEdge = lab({ text: 'Jefferson CO\nGovt-Golden', coveredPx: 1, covered: 1, coveredBy: { bus: 0.5, other: 0.5 }, cut: 'left' });
  assert.equal(labelCovered([rec([atEdge])], cfg).length, 0, 'a dropped cut name is not judged covered');
  assert.equal(labelCut([rec([atEdge])], cfg).length, 1, 'label-cut still reports the edge');
});

test('#581 pixel control: a road struck through a landmark name is caught; a clean landmark passes', () => {
  const clean = labelCovered([rec([lab({ cls: 'landmark', text: 'Elitch Gardens', coveredPx: 0, covered: 0, coveredBy: {} })])], cfg);
  assert.equal(clean.length, 0, 'clean control passes');
  const planted = labelCovered([rec([lab({ cls: 'landmark', text: 'Elitch Gardens', coveredPx: 0.3, covered: 0.8, coveredBy: { road: 0.9, other: 0.1 } })])], cfg);
  assert.equal(planted.length, 1, 'planted strike is caught');
  assert.equal(planted[0].cls, 'landmark');
  assert.equal(planted[0].level, 'lost');
});

test('config.severity caps a kind to a note (measured rate under 70%) and never raises one', () => {
  const r = rec([lab({ faint: 0.4 })]);
  assert.equal(labelFaint([r], cfg)[0].severity, 'fault', 'the detector alone says fault');
  const f = detectAll([r], cfg).find((x) => x.kind === 'label-faint');
  assert.equal(f.severity, 'note'); assert.equal(f.capped, true);
  assert.equal(detectAll([r], { ...cfg, severity: {} }).find((x) => x.kind === 'label-faint').severity, 'fault', 'a kind not listed keeps the detector\'s own');
});

test('label-faint: one finding per freeway class, per label otherwise', () => {
  const r = rec([lab({ cls: 'freeway', text: '76', id: null, faint: 0.5 }), lab({ cls: 'freeway', text: '25', id: null, faint: 0.6, box: [10, 10, 9, 9] }), lab({ faint: 0.4 })]);
  const f = labelFaint([r], cfg);
  assert.equal(f.length, 2);
  assert.equal(f.filter((x) => x.target === 'class:freeway').length, 1);
  assert.equal(f.find((x) => x.target === 'class:freeway').measure.shields, 2);
});

test('label-jump: a name that moves across its anchor between neighbouring zooms, and only then', () => {
  const at = (zoom, box, anchor, o = {}) => rec([lab({ text: 'Union Station', id: 89, box, anchor })], { id: `z${zoom}`, camera: { requested: { zoom, lat: 39.75, lon: -105 }, actual: { zoom, lat: 39.75, lon: -105 } }, ...o });
  // The z11.9 -> 12 handover in the pins fixture: the name flips from the right of its mark to the left.
  const f = labelJump([at(11.9, [245, 432, 72, 9], [201, 437]), at(12, [104, 385, 72, 9], [201, 437])], cfg);
  assert.equal(f.length, 1);
  assert.equal(f[0].view.id, 'z12', 'the finding belongs to the closer drawing');
  assert.equal(f[0].level, 'side');
  assert.ok(f[0].measure.movedPx > 100);
  // A small placement nudge, a zoom step too far apart, and a different camera raise nothing.
  assert.equal(labelJump([at(11.9, [245, 432, 72, 9], [201, 437]), at(12, [250, 434, 72, 9], [201, 437])], cfg).length, 0);
  assert.equal(labelJump([at(11.9, [245, 432, 72, 9], [201, 437]), at(12.85, [104, 385, 72, 9], [201, 437])], cfg).length, 0);
  assert.equal(labelJump([at(11.9, [245, 432, 72, 9], [201, 437]), at(12, [104, 385, 72, 9], [201, 437], { camera: { requested: { zoom: 12, lat: 39.76, lon: -105 }, actual: { zoom: 12, lat: 39.76, lon: -105 } } })], cfg).length, 0);
  // The theme is part of the pair: a dark record never pairs with a light one.
  assert.equal(labelJump([at(11.9, [245, 432, 72, 9], [201, 437]), at(12, [104, 385, 72, 9], [201, 437], { theme: 'light' })], cfg).length, 0);
});

test('label-under-control uses hidden, names the control', () => {
  const f = labelUnderControl([rec([lab({ hidden: 0.9, under: [{ sel: '#finder', share: 1 }] }), lab({ text: 'B', id: 2, hidden: 0.05 })])], cfg);
  assert.equal(f.length, 1);
  assert.equal(f[0].measure.control, '#finder');
});

test('label-cut: a fault only on views the page chose', () => {
  const l = lab({ cut: 'left' });
  assert.equal(labelCut([rec([l])], cfg)[0].severity, 'note');
  assert.equal(labelCut([rec([l], { set: 'picks' })], cfg)[0].severity, 'fault');
  assert.equal(labelCut([rec([lab({ cut: 'left', cls: 'place' })])], cfg).length, 0);
});

test('label-far: far from its own mark, or nearer another station', () => {
  const near = lab({ mark: { id: 1, d: 8, other: { id: 2, d: 40 } } });
  assert.equal(labelFar([rec([near])], cfg).length, 0);
  assert.equal(labelFar([rec([lab({ mark: { id: 1, d: 20, other: { id: 2, d: 60 } } })])], cfg)[0].level, 'far');
  const n = labelFar([rec([lab({ mark: { id: 1, d: 14, other: { id: 2, d: 9 } } })])], cfg)[0];
  assert.equal(n.level, 'nearer-other');
  assert.equal(n.leader, false);
  const withPointer = rec([lab({ mark: { id: 1, d: 30, other: null } })], { marks: [{ cls: 'pointer', box: [90, 200, 8, 8] }] });
  assert.equal(labelFar([withPointer], cfg).length, 0, 'a pointer beside the name is its leader line: the far end name stands where its line leaves the frame, arrow along it (#579, #685)');
  assert.equal(labelFar([rec([lab({ mark: { id: 1, d: 98, other: { id: 2, d: 15 } } })], { marks: [{ cls: 'pointer', box: [90, 200, 8, 8] }] })], cfg).length, 0, 'nearer another mark does not fault a pointing name whose arrow ties it to its own line');
  assert.equal(labelFar([rec([lab({ hub: true, mark: { id: 1, d: 30, other: null } })])], cfg).length, 0, 'a hub name may sit further off');
  // #685: a name at the view's usual gap, nearer a neighbouring mark on the same trunk
  // (stations a bar's width apart at the district zoom), is not far: names beside a thick
  // trunk sit at the drawing's width by design (notes/detect-run.md). Nearer-other counts
  // only when the name is also further off than usual for the view.
  const usual = [24, 25, 24, 26].map((d, i) => lab({ id: 10 + i, key: `u${i}`, box: [300 + i * 60, 300, 40, 9], mark: { id: 10 + i, d, other: null } }));
  const atUsual = lab({ mark: { id: 1, d: 24, other: { id: 2, d: 13 } } });
  assert.equal(labelFar([rec([...usual, atUsual])], cfg).length, 0, 'at the usual gap, a nearer neighbour bar on the trunk is not a far name');
  const beyondUsual = labelFar([rec([...usual, lab({ mark: { id: 1, d: 40, other: { id: 2, d: 13 } } })])], cfg);
  assert.equal(beyondUsual.length, 1, 'past the usual gap and nearer another mark still flags');
  assert.equal(beyondUsual[0].level, 'nearer-other');
});

test('label-overlap: one finding per pair, merged names too', () => {
  const a = lab({ key: 'a', text: 'A', id: 1, overlaps: [{ key: 'b', text: 'B', share: 0.3 }] }), b = lab({ key: 'b', text: 'B', id: 2, box: [110, 200, 40, 9], overlaps: [{ key: 'a', text: 'A', share: 0.2 }] });
  assert.equal(labelOverlap([rec([a, b])], cfg).length, 1);
  assert.equal(labelOverlap([rec([lab({ merged: ['Other'] })])], cfg)[0].level, 'merged');
  assert.equal(labelOverlap([rec([lab({ overlaps: [{ key: 'z', text: 'Z', share: 0.01 }] })])], cfg).length, 0);
});

test('name-missing: planned, end or hub station with a mark and no name', () => {
  const m = (id, box = [100, 300, 9, 9]) => ({ cls: 'station', id, box });
  const r = rec([lab({ id: 9 })], { marks: [m(7), m(8, [150, 350, 9, 9]), m(9, [200, 400, 9, 9]), m(5, [250, 450, 9, 9])] });
  const f = nameMissing([r], cfg);
  assert.deepEqual(f.map((x) => x.target).sort(), ['station#7'], 'end station 8 is not flagged where the plan covers the drawing and does not name it (#550)');
  assert.deepEqual(nameMissing([rec([], { drawing: 2, marks: [m(8)] })], cfg).map((x) => x.target), ['station#8'], 'with no plan for the drawing, an unnamed end station still flags');
  const hidden = rec([], { marks: [m(7, [100, 120, 9, 9])], controls: [{ sel: '#finder', box: [0, 0, 400, 100] }] });
  assert.equal(nameMissing([hidden], cfg).length, 0, 'a mark under a control is not in clear view');
  assert.ok(planIndex({ labels: [{ kind: 'station-name', id: 'station-name:7:0#1', stops: [{ sheet: 1 }] }] })[1].has(7));
  assert.equal(stationIndex([{ properties: { id: 3, name: 'X', end: true, lines: 'A B' } }])[3].end, true);
});

test('names-uneven: a big name beside an equal-rank neighbour drawn small or not at all', () => {
  const m = (id, x) => ({ cls: 'station', id, box: [x, 100, 9, 9], lines: 'A' });
  const big = lab({ id: 7, box: [0, 0, 40, 9] }), small = lab({ id: 9, box: [0, 0, 20, 4] });
  const f = namesUneven([rec([big, small], { marks: [m(7, 10), m(9, 60), m(8, 110)] })], cfg);
  assert.equal(f.length, 1);
  assert.equal(f[0].severity, 'note');
  // #685: station 8 has no name here and the lettering plan does not name it in this
  // drawing (cfg.plan[1] = {7}): a settled no-name (the whole-district drawing names far
  // ends only, #152/#158/#550), not an outranked neighbour. Station 9 drawn small still flags.
  assert.deepEqual(f[0].measure.outranked[0].unnamed, ['Nine']);
  assert.equal(namesUneven([rec([big, lab({ id: 9, box: [0, 0, 40, 9] })], { marks: [m(7, 10), m(9, 60)] })], cfg).length, 0);
  // A neighbour the plan does name in this drawing but the page draws with no name still flags.
  const planned = { ...cfg, plan: { 1: new Set([7, 8]) } };
  const g = namesUneven([rec([big], { marks: [m(7, 10), m(8, 60)] })], planned);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].measure.outranked[0].unnamed, ['Eight']);
});

test('chrome: faint control text, controls over the middle', () => {
  const c = { sel: '#finder', box: [10, 10, 380, 44], texts: [{ text: 'Search', ratio: 3.1, box: [20, 20, 80, 14] }, { text: 'ok', ratio: 6, box: [20, 30, 10, 10] }] };
  assert.equal(chromeFaint([rec([], { controls: [c] })], cfg).length, 1);
  assert.equal(chromeCovers([rec([], { controls: [c] })], cfg).length, 0);
  const mid = { sel: '#card', box: [0, 250, 402, 200], texts: [] };
  const f = chromeCovers([rec([], { controls: [mid] })], cfg)[0];
  assert.match(f.target, /phone-bars/);
  assert.ok(coveredShare([[0, 0, 100, 100]], 200, 200) > 0.24 && coveredShare([[0, 0, 100, 100]], 200, 200) < 0.26);
});

test('every finding has the shape the brief gives', () => {
  const r = rec([lab({ coveredPx: 0.3, covered: 1, hidden: 0.5, cut: 'left', faint: 0.5, mark: { id: 1, d: 30, other: null } })]);
  for (const f of detectAll([r], cfg)) {
    for (const k of ['kind', 'rule', 'drawing', 'theme', 'viewport', 'target', 'key', 'severity', 'text', 'measure', 'threshold', 'view', 'box', 'crop', 'link']) assert.ok(k in f, `${f.kind} lacks ${k}`);
    assert.equal(f.key, `${f.kind}|${f.drawing}|${f.target}`);
    assert.ok(['fault', 'note'].includes(f.severity));
    assert.ok(!/https?:/.test(f.link), 'no address in a link unless the environment gives one');
  }
});

test('collect: one finding per label across views, zooms and themes; worst instance; new / still / gone', () => {
  const a = labelCovered([rec([lab({ coveredPx: 0.1, covered: 0.3 })])], cfg)[0];
  const b = labelCovered([{ ...rec([lab({ coveredPx: 0.6, covered: 0.9 })], { id: 'v2', theme: 'light' }), camera: { actual: { zoom: 10.5, lat: 1, lon: 2 } } }], cfg)[0];
  const [m] = merge([a, b]);
  assert.equal(m.count, 2);
  assert.equal(m.level, 'lost');
  assert.deepEqual(m.themes, ['dark', 'light']);
  assert.deepEqual(m.zoomRange, [10, 10.5]);
  assert.ok(badness(b) > badness(a));
  assert.deepEqual(compare([{ key: 'x' }, { key: 'y' }], [{ key: 'y' }, { key: 'z' }]), { new: ['x'], still: ['y'], gone: ['z'] });
  assert.deepEqual(cutCounts([{ kind: 'label-cut', severity: 'note', drawing: 2 }, { kind: 'label-cut', severity: 'note', drawing: 2 }, { kind: 'label-cut', severity: 'fault', drawing: 2 }]), { 2: 2 });
});

test('score: pins found, missed, not this stage; plants found and gone without', () => {
  const pin = (o) => ({ id: 'p', kind: 'label-covered', status: 'open', view: { zoom: 10, lat: 39.7, lon: -105, theme: 'dark' }, targets: ['Somewhere'], ...o });
  const r = rec([lab({ coveredPx: 0.3, covered: 1 })]);
  const raw = detectAll([r], cfg);
  assert.equal(scorePins({ pins: [pin()], records: [r], raw })[0].result, 'found');
  assert.equal(scorePins({ pins: [pin({ targets: ['Elsewhere'] })], records: [r], raw })[0].result, 'missed');
  assert.equal(scorePins({ pins: [pin({ kind: 'truth-rail' })], records: [r], raw })[0].result, 'not this stage');
  assert.equal(scorePins({ pins: [pin({ notReproduced: ['Somewhere'] })], records: [r], raw })[0].result, 'not reproduced');
  assert.equal(scorePins({ pins: [pin({ view: { zoom: 11, lat: 0, lon: 0 } })], records: [r], raw })[0].result, 'no record');
  assert.ok(targetHit(pin(), raw.find((f) => f.kind === 'label-covered')));
  const planted = { ...rec([lab({ coveredPx: 0.3, covered: 1 })], { id: 'line-across-name' }), plant: { id: 1, text: 'Somewhere' } };
  const clean = rec([lab()], { id: 'clean' });
  const rows = scorePlants({ plants: [{ id: 'line-across-name', kind: 'label-covered' }], records: [planted, clean], raw: detectAll([planted, clean], cfg) });
  assert.equal(rows[0].found, true);
  assert.equal(rows[0].goneWithout, true);
});

test('score: a pin is judged on its own view and on the phone screenshot it names; line pins match by route', () => {
  const end = { route: 'N', station: 5, ink: [100, 200], badge: { at: [100, 170], r: 7 }, toBadge: 23, toMark: 0, inkShort: 0, ground: 0.8 };
  const own = rec([], { id: 'pin-a', ends: [{ ...end, route: 'C' }] });
  const shot = rec([], { id: 'shot-3', ends: [end], camera: { requested: { zoom: 9.36, lat: 39.8, lon: -105 }, actual: { zoom: 9.36, lat: 39.8, lon: -105 } } });
  const raw = detectAll([own, shot], cfg);
  const pin = { id: 'p03-N', kind: 'end-detached', status: 'open', route: 'N', shot: 'shot-3', view: { zoom: 10, lat: 39.7, lon: -105, theme: 'dark' } };
  const row = scorePins({ pins: [pin], records: [own, shot], raw })[0];
  assert.equal(row.result, 'missed', "the pin's own view shows the C line's end, not N's");
  assert.equal(row.shotResult, 'found');
});
