import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { OFF_FLAG, off } from '../qa/lib/faults.mjs';
import { faultsOff } from '../public/js/sheets/faults.js';

// The check entry points that can open the live or preview site. Each must
// quiet the page's fault reporting before it loads (#1183), or a test
// browser's failed request pages Chris. A new check that opens the live site
// belongs on this list, with quietFaults called before its first page load.
const LIVE_CHECKS = [
  'qa/checks/quiet-fixture.mjs',
  'qa/checks/sheets-fixture.mjs',
  'qa/screen/capture.mjs',
  'qa/lib/page.mjs',
  'qa/round/round.mjs',
  'qa/evaluation/run.mjs',
  'qa/deep-links/run.mjs',
  'qa/962-search/check.mjs',
  'qa/988-bad-network/check.mjs',
  'qa/989-spanish/walk.mjs',
  'qa/sheets.mjs',
  'qa/979-settling/capture.mjs',
  'qa/1082-station-names-edge/live-probe.mjs',
  'qa/perf/load.mjs',
  'qa/perf/interaction.mjs',
  'qa/948-contrast/capture.mjs',
  'qa/checks/review-captures.mjs',
  'qa/928-number-stack/capture.mjs',
  'qa/959-smooth/measure.mjs',
  'qa/fade-review/capture.mjs',
  'qa/975-contrast/capture.mjs',
  'qa/journeys/prototype.mjs',
  'qa/scorecard-1218/capture.mjs',
  'qa/scorecard-fixes/capture.mjs',
];

test('the shared helper sets the flag the page reads', () => {
  const fake = {};
  globalThis.window = fake;
  try {
    off(OFF_FLAG);
    assert.equal(fake[OFF_FLAG], true);
    assert.equal(faultsOff(''), true, 'the page reads the flag with no address help');
  } finally {
    delete globalThis.window;
  }
});

test('every check that opens the live or preview site quiets faults first', () => {
  const missing = [];
  for (const file of LIVE_CHECKS) {
    const body = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    // A file may call quietFaults itself or inherit the quiet page fixture.
    if (!/\bquietFaults\s*\(/.test(body) && !/quiet-fixture\.mjs/.test(body)) missing.push(file);
  }
  assert.deepEqual(missing, [],
    'These checks can open the live or preview site without turning the page\'s fault reporting off (#1183):\n' +
    missing.join('\n') + '\nCall quietFaults(page) from qa/lib/faults.mjs before the first page load.');
});
