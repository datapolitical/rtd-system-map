// Stage 5: the three settled decisions the checks now model (decision log 2026-11-01).
// No RTD facts here beyond what the log and style.js already say; no line is named.
import test from 'node:test';
import assert from 'node:assert/strict';
import { positioningOnly } from './truth.mjs';
import { colourGround } from './detect/colour-ground.mjs';
import { truthColour } from './detect/truth-colour.mjs';
import { railInk } from '../../public/js/sheets/style.js';

const feedOf = (lines) => ({ lines: new Map(Object.entries(lines)) });

test('a one-pattern line stopping only where other lines stop is positioning, not a fault', () => {
  const feed = feedOf({
    A: { patterns: { p: ['s1', 's2'] }, served: new Set(['s1', 's2']) },
    B: { patterns: { p: ['s1', 's2', 's3'] }, served: new Set(['s1', 's2', 's3']) },
  });
  assert.equal(positioningOnly(feed, 'A'), true);
});

test('a line with two patterns, or with its own station, is not positioning', () => {
  const two = feedOf({
    A: { patterns: { p: ['s1'], q: ['s2'] }, served: new Set(['s1', 's2']) },
    B: { patterns: { p: ['s1', 's2'] }, served: new Set(['s1', 's2']) },
  });
  assert.equal(positioningOnly(two, 'A'), false);
  const own = feedOf({
    A: { patterns: { p: ['s9'] }, served: new Set(['s9']) },
    B: { patterns: { p: ['s1'] }, served: new Set(['s1']) },
  });
  assert.equal(positioningOnly(own, 'A'), false);
});

test('a cased rail line passes on its casing though its fill is under 3:1', () => {
  const drawings = [{ drawing: '4', grounds: [{ role: 'land', hex: '#ffffff' }], lines: [{ id: 'R', rail: true, drawn: true, color: [240, 240, 240], casing: [20, 20, 20], alpha: 1, width: 3 }], marks: [] }];
  const { findings } = colourGround({ theme: 'light', drawings });
  assert.equal(findings.filter((f) => f.target.startsWith('R~')).length, 0);
});

test('the same pale line without a casing still fails', () => {
  const drawings = [{ drawing: '4', grounds: [{ role: 'land', hex: '#ffffff' }], lines: [{ id: 'R', rail: true, drawn: true, color: [240, 240, 240], alpha: 1, width: 3 }], marks: [] }];
  const { findings } = colourGround({ theme: 'light', drawings });
  assert.ok(findings.some((f) => f.target.startsWith('R~')));
});

import { readFile, readdir } from 'node:fs/promises';
import { SQUARED, citeDecision } from './decision-kinds.mjs';
import { steadyStyle, settledHandoff } from './detect/steady-style.mjs';
import { STEADY_CONFIG } from './lib/steady-config.mjs';

const here = (p) => new URL(p, import.meta.url);
// Every finding kind the checks can raise: `kind: 'x'` and `finding('x'` in the checks' own code (mark kinds are not finding kinds).
async function emittedKinds() {
  const out = new Set();
  const walk = async (dir) => {
    for (const e of await readdir(here(dir), { withFileTypes: true })) {
      if (e.isDirectory()) { if (!['fixtures', 'notes'].includes(e.name)) await walk(`${dir}${e.name}/`); continue; }
      if (!e.name.endsWith('.mjs') || e.name.endsWith('.test.mjs')) continue;
      const src = await readFile(here(`${dir}${e.name}`), 'utf8');
      for (const m of src.matchAll(/(?:kind:\s*|finding\(\s*)'([a-z]+(?:-[a-z0-9]+)+)'/g)) out.add(m[1]);
    }
  };
  await walk('./');
  for (const mark of ['badge-text']) out.delete(mark);
  return out;
}

test('every check kind has a row in decision-kinds.mjs, and no row is for a kind nothing raises', async () => {
  const emitted = await emittedKinds();
  for (const k of emitted) assert.ok(SQUARED[k], `new kind with no decision row: ${k} (add it to decision-kinds.mjs and notes/decisions.md)`);
  for (const k of Object.keys(SQUARED)) assert.ok(emitted.has(k), `row for a kind no check raises: ${k}`);
});

test('every row is well formed, and a row where the map breaks a decision carries the citation', () => {
  for (const [k, r] of Object.entries(SQUARED)) {
    assert.ok(['modelled', 'stands', 'breaks'].includes(r.outcome), k);
    assert.ok(Array.isArray(r.decisions), k);
    for (const d of r.decisions) assert.match(d, /^(20\d\d-\d\d-\d\d|style\.js) /, `${k}: a decision starts with its date`);
    if (r.outcome === 'breaks') assert.match(r.cite, /20\d\d-\d\d-\d\d/, `${k}: cite the decision's date`);
    if (r.outcome === 'modelled') assert.ok(r.decisions.length, `${k}: a modelled row names its decision`);
  }
});

test('decisions.md has a row for every kind and for each of the owner\'s listed items', async () => {
  const md = await readFile(here('./notes/decisions.md'), 'utf8');
  for (const k of Object.keys(SQUARED)) assert.ok(md.includes(`| ${k} |`), `decisions.md has no row for ${k}`);
  for (let i = 1; i <= 17; i++) assert.ok(new RegExp(`^\\| ${i} \\|`, 'm').test(md.split('## Owner')[1] ?? ''), `decisions.md has no row for owner item ${i}`);
});

test('citeDecision adds the decision to a finding where the map breaks one, and leaves the rest', () => {
  const f = citeDecision({ kind: 'label-covered', text: 'x.' });
  assert.match(f.text, /2026-11-06 no name covers a line/);
  assert.ok(f.decisions.length);
  assert.equal(citeDecision({ kind: 'truth-order', text: 'y.' }).text, 'y.');
  assert.equal(citeDecision(citeDecision({ kind: 'label-covered', text: 'x.' })).text, f.text, 'twice adds it once');
});

// A badge's rim is the line's casing where the light theme gives it one, else the ground; the letter's ink is
// not an outline, so a pale disc with a ground rim is judged as drawn.
test('a pale badge disc is not passed on its letter ink', () => {
  const drawings = [{ drawing: '4', grounds: [{ role: 'land', hex: '#ffffff' }], lines: [], marks: [{ kind: 'badge', id: 'badge-Q', color: [240, 240, 240], halo: [255, 255, 255], ink: '#000000', alpha: 1 }] }];
  assert.equal(colourGround({ theme: 'light', drawings }).findings.filter((f) => f.target.startsWith('badge-Q~')).length, 1);
});

test('a bus line under 3:1 stays a note and its text cites the decision that sets bus steps below rail', () => {
  const drawings = [{ drawing: '2', grounds: [{ role: 'land', hex: '#ffffff' }], lines: [{ id: 'bus-c60', rail: false, drawn: true, color: [200, 200, 200], alpha: 1, width: 1 }], marks: [] }];
  const [f] = colourGround({ theme: 'light', drawings }).findings;
  assert.equal(f.severity, 'note');
  assert.match(f.text, /2026-11-12/);
});

const line = (id, rgb) => ({ id, rail: false, drawn: true, color: rgb, alpha: 1, width: 2 });
const lightOf = (d, lines) => ({ drawing: d, grounds: [{ role: 'land', hex: '#ffffff' }], lines });
const run = (a, b, ids) => steadyStyle({ order: [a, b], themes: { light: [lightOf(a, ids.map((i) => line(i, [200, 200, 200]))), lightOf(b, ids.map((i) => line(i, [90, 90, 160])))] } });

test('the opening sheet\'s hairline: the plain quiet bus step changes colour at the next drawing by decision, not as a fault', () => {
  assert.equal(run('1', '1.5', ['bus-c30']).findings.length, 0);
  assert.equal(settledHandoff('bus-c30', '1', '1.5'), 'opening');
});
test('the overview hands off to the band at sheet 2: a frequent step and a quiet express/airport/pair step change by decision', () => {
  assert.equal(run('1.5', '2', ['bus-c10', 'bus-c60-express', 'bus-c30-airport', 'bus-pair-c60']).findings.length, 0);
});
test('the same colour changes anywhere else, or for a rail line or another class, are still faults', () => {
  assert.equal(run('2', '2.5', ['bus-c30']).findings.length, 1);
  assert.equal(run('1.5', '2', ['bus-c30']).findings.length, 1, 'the plain quiet step is the same ink either side of sheet 2');
  assert.equal(run('1', '1.5', ['bus-c60-express']).findings.length, 1, 'the hairline is the plain step only');
  assert.equal(run('1', '1.5', ['A']).findings.length, 1, 'a rail line');
});

test('the settled handoffs are the numbers style.js uses', async () => {
  const src = await readFile(here('../../public/js/sheets/style.js'), 'utf8');
  const { openingThrough, overviewBefore } = STEADY_CONFIG.style.settled;
  assert.ok(src.includes(`n <= ${openingThrough} ? t.hairline`), 'busInk: the opening sheet\'s hairline');
  assert.ok(src.includes(`const overview = n < ${overviewBefore};`), 'style.js: the overview is every drawing before sheet 2');
});

test('a line drawn in its ink-rule colour is not a truth-colour fault even when far from the raw feed colour', () => {
  const feedHex = 'c4d600'; // a pale feed colour the rule cases instead of darkening
  const want = railInk('light', `#${feedHex}`).line;
  const hexRgb = (h) => [0, 2, 4].map((i) => parseInt(String(h).replace('#', '').slice(i, i + 2), 16));
  const drawings = [{ drawing: '4', lines: [{ id: 'Q', rail: true, drawn: true, color: hexRgb(want) }, { id: 'Z', rail: true, drawn: true, color: [10, 10, 200] }] }];
  const { findings } = truthColour({ drawings, feed: { Q: feedHex, Z: '0a0ac8' } });
  assert.equal(findings.filter((f) => f.target === 'route:Q').length, 0);
});
