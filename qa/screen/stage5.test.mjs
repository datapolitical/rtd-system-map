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

import { SQUARED } from './decision-kinds.mjs';

test('every check kind is squared against the decision log', async () => {
  const kinds = new Set(Object.keys(SQUARED));
  // Kinds the detectors can emit (kind: '...' in detect/ plus truth kinds).
  const { readFile, readdir } = await import('node:fs/promises');
  const det = await readdir(new URL('./detect/', import.meta.url));
  const emitted = new Set(['truth-feed', 'truth-line', 'truth-station', 'truth-order', 'truth-drawn', 'truth-bus']);
  for (const f of det) {
    if (!f.endsWith('.mjs')) continue;
    const src = await readFile(new URL(`./detect/${f}`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/kind:\s*'([^']+)'/g)) if (!['rail', 'bus', 'station', 'stop', 'badge'].includes(m[1])) emitted.add(m[1]);
  }
  for (const k of emitted) assert.ok(kinds.has(k), `new kind with no decisions.md row: ${k}`);
});

test('a line drawn in its ink-rule colour is not a truth-colour fault even when far from the raw feed colour', () => {
  const feedHex = 'c4d600'; // a pale feed colour the rule cases instead of darkening
  const want = railInk('light', `#${feedHex}`).line;
  const hexRgb = (h) => [0, 2, 4].map((i) => parseInt(String(h).replace('#', '').slice(i, i + 2), 16));
  const drawings = [{ drawing: '4', lines: [{ id: 'Q', rail: true, drawn: true, color: hexRgb(want) }, { id: 'Z', rail: true, drawn: true, color: [10, 10, 200] }] }];
  const { findings } = truthColour({ drawings, feed: { Q: feedHex, Z: '0a0ac8' } });
  assert.equal(findings.filter((f) => f.target === 'route:Q').length, 0);
});
