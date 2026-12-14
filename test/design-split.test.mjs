import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

// Issue #68: DESIGN.md is split into principles, specification, decision log
// and measurements. DESIGN.md itself is the specification; the other three
// live in docs/. The moved sections keep their § headings in DESIGN.md as
// pointers (the pattern the 2026-12-11 split used), so existing references
// to DESIGN.md sections keep resolving.

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the four documents exist', () => {
  for (const p of ['DESIGN.md', 'docs/principles.md', 'docs/decisions/0000-to-2026-12-14.md', 'docs/measurements.md']) {
    assert.ok(existsSync(new URL(`../${p}`, import.meta.url)), `${p} is missing`);
  }
});

test('principles.md carries the six principles, in order', () => {
  const doc = read('docs/principles.md');
  assert.match(doc, /^## Principles$/m);
  const leads = [
    'Nothing a rider acts on is wrong',
    'It is a pleasure to use, and everything can be read',
    'How often service comes is obvious at a glance',
    'Every label clearly belongs to one thing',
    'The map is calm, not crowded',
    'The map looks designed by a person',
  ];
  let last = -1;
  for (const lead of leads) {
    const at = doc.indexOf(lead);
    assert.ok(at > last, `"${lead}" is missing or out of order`);
    last = at;
  }
});

test('DESIGN.md keeps a Principles pointer and no longer carries the full text', () => {
  const doc = read('DESIGN.md');
  assert.match(doc, /^## Principles$/m);
  assert.match(doc, /docs\/principles\.md/);
  assert.doesNotMatch(doc, /DENVER and AURORA are not drawn in a phone/);
});

test('measurements.md carries the Milestones measured record', () => {
  const doc = read('docs/measurements.md');
  assert.match(doc, /^## Milestones$/m);
  // Dated results recorded under the milestones, not current rules.
  for (const needle of [
    '6.7 s on slow 4G against V1',
    'marks 1, 1 at 10 and 10.5 before, 0, 0 after',
    'every station name within 24.4 px',
    '20 to 26 bus',
  ]) {
    assert.ok(doc.includes(needle), `measurements.md is missing: ${needle.slice(0, 40)}…`);
  }
});

test('DESIGN.md keeps a Milestones pointer, and Launch and versions stays in the specification', () => {
  const doc = read('DESIGN.md');
  assert.match(doc, /^## Milestones$/m);
  assert.match(doc, /docs\/measurements\.md/);
  assert.match(doc, /^### Launch and versions$/m);
  assert.match(doc, /A release is a tag on `main`/);
  // The historical measured paragraphs moved out.
  assert.doesNotMatch(doc, /6\.7 s on slow 4G against V1/);
});

test('the decision log is built from docs/decisions/, pointed to from DESIGN.md', () => {
  const doc = read('DESIGN.md');
  assert.match(doc, /docs\/decision-log\.md/);
  assert.match(read('docs/decisions/0000-to-2026-12-14.md'), /^## Decision log$/m);
});

test('no top-level DESIGN.md section was lost in the split', () => {
  const doc = read('DESIGN.md');
  for (const heading of [
    'Principles', 'Objective', 'Who it is for', 'Why', 'Zero maintenance',
    'Non-goals', 'What people can do', 'Data', 'Map design', 'Five sheets',
    'Interface', 'Installed on a phone', 'Voice', 'Quality floor',
    'Design review rubric', 'Validation', 'Architecture', 'Unattended work',
    'Milestones', 'Open questions', 'Decision log', 'Sources',
  ]) {
    const re = new RegExp(`^## ${heading}`, 'm');
    assert.match(doc, re, `DESIGN.md lost its "${heading}" section`);
  }
});
