// Colour arithmetic and the colour-close check (qa/screen/). Colours here are made up.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { composite, contrastRatio, deltaE, deltaE2000, parse, simulate, toHex, toLab } from '../qa/screen/lib/colour.mjs';
import { CONFIG, colourClose, measurePairs } from '../qa/screen/detect/colour-close.mjs';
import { meetingPairs } from '../qa/screen/lib/style-lines.mjs';

// Sharma, Wu and Dalal (2005), supplementary test data: [Lab1, Lab2, expected CIEDE2000].
const SHARMA = [
  [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
  [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
  [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412],
  [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
  [[50, -1.1848, -84.8006], [50, 0, -82.7485], 1.0],
  [[50, -0.9009, -85.5211], [50, 0, -82.7485], 1.0],
  [[50, 0, 0], [50, -1, 2], 2.3669],
  [[50, -1, 2], [50, 0, 0], 2.3669],
  [[50, 2.49, -0.001], [50, -2.49, 0.0009], 7.1792],
  [[50, 2.49, -0.001], [50, -2.49, 0.001], 7.1792],
  [[50, 2.49, -0.001], [50, -2.49, 0.0011], 7.2195],
  [[50, -0.001, 2.49], [50, 0.0009, -2.49], 4.8045],
  [[50, 2.5, 0], [50, 0, -2.5], 4.3065],
  [[50, 2.5, 0], [73, 25, -18], 27.1492],
  [[50, 2.5, 0], [61, -5, 29], 22.8977],
  [[50, 2.5, 0], [56, -27, -3], 31.903],
  [[50, 2.5, 0], [58, 24, 15], 19.4535],
  [[50, 2.5, 0], [50, 3.1736, 0.5854], 1.0],
];

test('CIEDE2000 matches the published Sharma, Wu and Dalal pairs to four places', () => {
  for (const [a, b, expected] of SHARMA) {
    assert.equal(deltaE2000(a, b).toFixed(4), expected.toFixed(4), `${a} vs ${b}`);
  }
});

test('contrast ratio: black on white is 21, a colour on itself is 1', () => {
  assert.equal(contrastRatio([0, 0, 0], [255, 255, 255]).toFixed(4), '21.0000');
  assert.equal(contrastRatio([255, 255, 255], [0, 0, 0]).toFixed(4), '21.0000');
  assert.equal(contrastRatio([12, 99, 200], [12, 99, 200]), 1);
  // Mid grey #767676 on white is the usual 4.54:1 marker.
  assert.equal(contrastRatio(parse('#767676').rgb, [255, 255, 255]).toFixed(2), '4.54');
});

test('Lab of white is L 100 with no chroma; of black is 0', () => {
  const [l, a, b] = toLab([255, 255, 255]);
  assert.ok(Math.abs(l - 100) < 0.01 && Math.abs(a) < 0.01 && Math.abs(b) < 0.01);
  assert.ok(Math.abs(toLab([0, 0, 0])[0]) < 1e-9);
});

test('parse reads hex, rgb(), rgba() and hsl()', () => {
  assert.deepEqual(parse('#f80').rgb, [255, 136, 0]);
  assert.deepEqual(parse('#102030').rgb, [16, 32, 48]);
  assert.equal(parse('#10203080').a.toFixed(2), '0.50');
  assert.deepEqual(parse('rgb(10, 20, 30)').rgb, [10, 20, 30]);
  assert.deepEqual(parse('rgba(10 20 30 / 0.25)'), { rgb: [10, 20, 30], a: 0.25 });
  assert.deepEqual(parse('rgb(100%, 0%, 50%)').rgb, [255, 0, 127.5]);
  assert.deepEqual(parse('hsl(0, 100%, 50%)').rgb.map(Math.round), [255, 0, 0]);
  assert.deepEqual(parse('hsl(120deg 100% 25%)'.replace('deg', '')).rgb.map(Math.round), [0, 128, 0]);
  assert.deepEqual(parse('hsla(240, 100%, 50%, 0.5)').a, 0.5);
  assert.throws(() => parse('not a colour'));
});

test('compositing: half of white over black is mid grey; opacity 1 keeps the colour', () => {
  assert.deepEqual(composite([255, 255, 255], [0, 0, 0], 0.5), [127.5, 127.5, 127.5]);
  assert.deepEqual(composite([10, 20, 30], [200, 200, 200], 1), [10, 20, 30]);
  assert.deepEqual(composite([10, 20, 30], [200, 200, 200], 0), [200, 200, 200]);
});

test('colour-vision simulation keeps greys grey and collapses what each type cannot tell apart', () => {
  for (const kind of ['protan', 'deutan', 'tritan']) {
    const grey = simulate([128, 128, 128], kind);
    assert.ok(grey.every((c) => Math.abs(c - 128) < 2), `${kind} keeps grey`);
  }
  // Red and green look far apart normally and much closer to protan and deutan eyes.
  const [red, green] = [[200, 40, 40], [40, 160, 40]];
  const normal = deltaE(red, green);
  assert.ok(deltaE(simulate(red, 'protan'), simulate(green, 'protan')) < normal / 2);
  assert.ok(deltaE(simulate(red, 'deutan'), simulate(green, 'deutan')) < normal / 2);
  assert.ok(toHex([255, 0, 0]) === '#ff0000');
});

const GROUND = '#101820';
const line = (id, color, extra = {}) => ({ id, cls: id.startsWith('bus-') ? id : 'rail', color, width: 6, opacity: 1, ...extra });

test('measurePairs lists every pair, closest first, with all four views', () => {
  const pairs = measurePairs({ ground: GROUND, lines: [line('P', '#cc2244'), line('Q', '#cc2346'), line('R', '#22aa66')] });
  assert.equal(pairs.length, 3);
  assert.equal(pairs[0].target, 'P~Q');
  assert.ok(pairs[0].normal < 2);
  for (const p of pairs) for (const v of ['normal', 'protan', 'deutan', 'tritan']) assert.equal(typeof p[v], 'number');
  assert.deepEqual(pairs.map((p) => p.normal), [...pairs.map((p) => p.normal)].sort((a, b) => a - b));
});

test('colours are composited over the ground before they are compared', () => {
  // Two different colours that look identical once the faint one is laid over the ground.
  const faint = line('F', '#ffffff', { opacity: 0.5 });
  const solid = line('S', '#888c8f');
  const [pair] = measurePairs({ ground: '#101820', lines: [faint, solid] });
  const [plain] = measurePairs({ ground: '#101820', lines: [line('F', '#ffffff'), solid] });
  assert.ok(pair.normal < plain.normal / 3, 'opacity brings it near the solid line');
  assert.equal(pair.shownA, '#888c90', 'half of white over the ground');
  assert.equal(pair.shownB, '#888c8f');
});

test('a close pair that meets is a fault, one that never meets is a note, an unknown one is a note', () => {
  const lines = [line('P', '#cc2244'), line('Q', '#cc2346'), line('R', '#22aa66')];
  const meets = new Set(['P~Q']);
  const { findings } = colourClose({ drawing: '3', theme: 'dark', ground: GROUND, lines, meets });
  assert.equal(findings.length, 1);
  const f = findings[0];
  assert.equal(f.kind, 'colour-close');
  assert.equal(f.rule, 'KD-05');
  assert.equal(f.severity, 'fault');
  assert.equal(f.key, 'colour-close|3|P~Q');
  assert.equal(f.measure.meets, true);
  assert.deepEqual(Object.keys(f.measure).sort(), ['deutan', 'meets', 'normal', 'protan', 'tritan']);
  assert.deepEqual(f.evidence.ground, '#101820');
  assert.equal(f.evidence.a.id, 'P');
  assert.equal(typeof f.text, 'string');
  assert.equal(colourClose({ drawing: '3', theme: 'dark', ground: GROUND, lines, meets: new Set() }).findings[0].severity, 'note');
  assert.equal(colourClose({ drawing: '3', theme: 'dark', ground: GROUND, lines }).findings[0].severity, 'note');
  assert.equal(colourClose({ drawing: '3', theme: 'dark', ground: GROUND, lines, meets: (a, b) => a === 'P' && b === 'Q' }).findings[0].severity, 'fault');
});

test('severity: normal-level and meets is a fault; cvd-level is a note even when it meets; never meets is a note', () => {
  const run = (lines, meets) => colourClose({ drawing: '2', theme: 'dark', ground: GROUND, lines, meets }).findings;
  // 1. Close in normal vision and meets: fault, level normal.
  const [close] = run([line('P', '#cc2244'), line('Q', '#cc2346')], new Set(['P~Q']));
  assert.equal(close.level, 'normal');
  assert.equal(close.severity, 'fault');
  // 2. Close in normal vision, never meets: note, level normal.
  const [apart] = run([line('P', '#cc2244'), line('Q', '#cc2346')], new Set());
  assert.equal(apart.level, 'normal');
  assert.equal(apart.severity, 'note');
  // 3. Clear in normal vision, close only to a colour-vision view, and meets: still a note, level cvd.
  const lines = [line('P', '#c04040'), line('R', '#4a7a2a')];
  const [cvd] = run(lines, new Set(['P~R']));
  assert.ok(cvd.measure.normal >= CONFIG.thresholds.normal, 'not under the normal-vision threshold');
  assert.equal(cvd.level, 'cvd');
  assert.equal(cvd.severity, 'note');
  assert.equal(cvd.measure.meets, true);
});

test('thresholds are arguments; a pair clear in every view raises nothing', () => {
  const lines = [line('P', '#cc2244'), line('R', '#2244cc')];
  const strict = { normal: 1, protan: 1, deutan: 1, tritan: 1 };
  assert.equal(colourClose({ drawing: 1, theme: 'light', ground: '#f5f3ef', lines, thresholds: strict }).findings.length, 0);
  const loose = { normal: 200, protan: 0, deutan: 0, tritan: 0 };
  assert.equal(colourClose({ drawing: 1, theme: 'light', ground: '#f5f3ef', lines, thresholds: loose }).findings.length, 1);
  assert.ok(CONFIG.thresholds.normal > 0 && CONFIG.thresholds.protan > 0);
});

test('a pair only a colour-vision view brings together is flagged, and the text says whose eyes', () => {
  // Red and green of one lightness: apart in normal vision, near in deutan.
  const lines = [line('P', '#c04040'), line('R', '#4a7a2a')];
  const { pairs, findings } = colourClose({ drawing: 1, theme: 'dark', ground: GROUND, lines, thresholds: { normal: 1, protan: 12, deutan: 12, tritan: 12 } });
  assert.ok(pairs[0].normal > 10);
  assert.equal(findings.length, 1);
  assert.match(findings[0].text, /colour vision/);
});

test('bus pairs sharing an ink are tabled but not flagged unless asked', () => {
  const lines = [line('bus-c5', '#8899cc'), line('bus-c10', '#8899cc'), line('X', '#33dd99')];
  const flagged = (opts) => colourClose({ drawing: 1, theme: 'dark', ground: GROUND, lines, ...opts }).findings.map((f) => f.target);
  assert.deepEqual(flagged({}), []);
  assert.deepEqual(flagged({ includeBusBus: true }), ['bus-c10~bus-c5']);
});

test('meetingPairs finds touching, crossing and near lines, not far ones', () => {
  const seg = (id, ...xy) => ({ id, xy });
  const found = meetingPairs([
    seg('cross', [0, 0], [100, 100]),
    seg('crossed', [0, 100], [100, 0]),
    seg('near', [0, 105], [100, 105]), // 5 px under the end of 'crossed' (y 100)
    seg('far', [0, 400], [100, 400]),
    seg('alongside', [300, 0], [300, 100]),
    seg('beside', [310, 0], [310, 100]),
  ], 12, 12);
  assert.ok(found.has('cross~crossed'), 'crossing');
  assert.ok(found.has('alongside~beside'), '10 px apart is within 12');
  assert.ok(found.has('crossed~near'), '5 px apart');
  assert.ok(![...found].some((k) => k.split('~').includes('far')), '295 px from the rest, far meets nothing');
  const touching = meetingPairs([seg('a', [0, 0], [10, 0]), seg('b', [10, 0], [10, 10])], 12, 12);
  assert.ok(touching.has('a~b'), 'touching ends meet');
  const apart = meetingPairs([seg('a', [0, 0], [10, 0]), seg('b', [0, 13], [10, 13])], 12, 12);
  assert.equal(apart.size, 0, '13 px apart does not');
});

test('a quiet airport bus line stands clear of every drawn rail line in both themes', async () => {
  // The nightly finding E~bus-c60-airport-tier-peak (dark, drawings 2 and 2.5): a quiet-step
  // airport street (the tier-peak class is one) drawn in an indigo 13.6 CIEDE2000 from the
  // drawn violet rail ink where the two meet. The quiet airport tone is derived from the rail
  // colours RTD gives (style.js) and must clear every drawn rail ink with margin over the
  // detector's thresholds (normal 16, each colour-vision view 6), in normal and simulated
  // vision, in both themes. No line is named: every colour in the list is checked.
  const { airportInk, railInk } = await import('../public/js/sheets/style.js');
  const colors = ['#57C1E9', '#4E9D2D', '#F79239', '#552683', '#F6B221', '#9F26B5', '#C4D600', '#B71318', '#009DAA'];
  for (const theme of ['dark', 'light']) {
    const quiet = parse(airportInk(theme, 2, colors).c60).rgb;
    for (const color of colors) {
      const rail = parse(railInk(theme, color).line).rgb;
      const at = `${theme}: quiet airport ink vs drawn rail ${railInk(theme, color).line} (from ${color})`;
      assert.ok(deltaE(quiet, rail) >= 17, `${at} in normal vision`);
      for (const view of ['protan', 'deutan', 'tritan']) {
        assert.ok(deltaE(simulate(quiet, view), simulate(rail, view)) >= 6.5, `${at} as ${view} sees it`);
      }
    }
  }
});

// The real style, built in Node. Needs the built data (public/data/, not committed): skipped without it.
import fs from 'node:fs';
const HAVE_DATA = fs.existsSync(new URL('../public/data/sheets.json', import.meta.url)) && fs.existsSync(new URL('../public/data/sheet-3.geojson', import.meta.url));
test('the page style gives each drawing a list of drawn lines, in both themes, with no browser', { skip: !HAVE_DATA && 'public/data is not built here' }, async () => {
  const { drawingLines } = await import('../qa/screen/lib/style-lines.mjs');
  const ground = {};
  for (const theme of ['dark', 'light']) {
    const [d] = await drawingLines({ theme, only: ['3'] });
    assert.equal(d.drawing, '3');
    ground[theme] = toHex(d.ground);
    assert.ok(d.lines.some((l) => l.cls === 'rail') && d.lines.some((l) => l.cls.startsWith('bus-')));
    for (const l of d.lines) {
      assert.ok(l.color.length === 3 && l.color.every((c) => c >= 0 && c <= 255), l.id);
      assert.ok(l.width > 0 && l.opacity > 0 && l.opacity <= 1, l.id);
    }
    assert.ok(d.meets instanceof Set);
    const { findings } = colourClose({ drawing: d.drawing, theme, ground: toHex(d.ground), lines: d.lines.map((l) => ({ ...l, color: toHex(l.color) })), meets: d.meets });
    for (const f of findings) assert.match(f.key, /^colour-close\|3\|/);
  }
  assert.notEqual(ground.dark, ground.light);
});
