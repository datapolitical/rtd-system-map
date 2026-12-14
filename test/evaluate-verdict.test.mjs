import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildReport, limitsFor, GATES, ROWS, SOURCES, applicableSources } from '../qa/evaluation/rubric.mjs';
import { auditData, isGating } from '../qa/evaluation/build-audit.mjs';
import { RUNNERS, exitCodeFor, testCounts } from '../qa/evaluation/evaluate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const feature = (properties, type, coordinates) => ({ type: 'Feature', properties, geometry: { type, coordinates } });
const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'evaluate-test-'));
const write = (dir, name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));

// A small but complete build: two served stations, one rail route, one bus
// street and stop, on a whole-district sheet and on a detail sheet.
function makeBuild() {
  const dir = scratch();
  const stations = [0, 1].map((i) => feature({ id: `s${i}`, name: `Station ${i}`, label: `Station ${i}`, lines: 'R', served: true }, 'Point', [i * 0.01, 0]));
  const routes = [feature({ route: 'R', mode: 'rail' }, 'LineString', [[0, 0], [0.01, 0]])];
  const drawn = stations.flatMap((s) => {
    const [lon] = s.geometry.coordinates;
    return [
      feature({ kind: 'station', shape: 'bar', ...s.properties }, 'LineString', [[lon, -0.00001], [lon, 0.00001]]),
      feature({ kind: 'station', shape: 'name', ...s.properties }, 'Point', [lon, 0]),
    ];
  });
  const shared = [
    feature({ kind: 'rail', route: 'R' }, 'LineString', [[0, 0], [0.01, 0]]),
    feature({ kind: 'letter', route: 'R' }, 'Point', [0.005, 0.00002]),
    feature({ kind: 'bus', routes: '12' }, 'LineString', [[0, 0], [0.01, 0]]),
    feature({ kind: 'stop', id: 'stop-a', routes: '12' }, 'Point', [0.005, 0]),
  ];
  write(dir, 'stations.geojson', { type: 'FeatureCollection', features: stations });
  write(dir, 'routes.geojson', { type: 'FeatureCollection', features: routes });
  write(dir, 'sheet-0.geojson', { type: 'FeatureCollection', features: [shared[0], shared[1]] });
  write(dir, 'sheet-2.geojson', { type: 'FeatureCollection', features: [...drawn, ...shared] });
  write(dir, 'sheet-4.geojson', { type: 'FeatureCollection', features: [...drawn, ...shared] });
  return dir;
}

const realData = path.join(REPO, 'public/data');
const hasRealData = fs.existsSync(path.join(realData, 'stations.geojson'));

test('the rubric report has the three gates and all ten rows, and no invented score', () => {
  const report = buildReport({ tier: 'cheap', results: { tests: { verdict: 'pass' } } });
  assert.deepEqual(Object.keys(report.gates), GATES.map((g) => g.id));
  assert.deepEqual(Object.keys(report.rows), ROWS.map((r) => r.id));
  for (const r of [...Object.values(report.gates), ...Object.values(report.rows)]) {
    assert.ok(['pass', 'fail', 'unmeasured'].includes(r.verdict), r.verdict);
  }
  assert.ok(!('score' in report), 'the report never carries a numeric score');
  assert.equal(report.overall, 'incomplete');
});

test('a gate fails on one failed check, passes only when every applicable check passed, and is unmeasured with none', () => {
  const cheap = applicableSources({ tier: 'cheap' });
  const accurateSources = cheap.filter((s) => SOURCES[s].gates?.includes('Accurate'));
  const allPass = Object.fromEntries(accurateSources.map((s) => [s, { verdict: 'pass' }]));
  assert.equal(buildReport({ tier: 'cheap', results: allPass }).gates.Accurate.verdict, 'pass');
  assert.equal(buildReport({ tier: 'cheap', results: { ...allPass, tests: { verdict: 'fail', worst: 'one test' } } }).gates.Accurate.verdict, 'fail');
  assert.equal(buildReport({ tier: 'cheap', results: {} }).gates.Accurate.verdict, 'unmeasured');
  // A missing applicable check keeps the gate from passing even when the others did.
  assert.equal(buildReport({ tier: 'cheap', results: { tests: { verdict: 'pass' } } }).gates.Accurate.verdict, 'unmeasured');
});

test('the cheap tier says what it cannot see, and the browser tier names its skipped checks', () => {
  const cheap = buildReport({ tier: 'cheap' });
  assert.equal(cheap.gates.Legible.verdict, 'unmeasured');
  assert.equal(cheap.gates.Smooth.verdict, 'unmeasured');
  assert.ok(cheap.unmeasured.some((u) => /accessibility check was not run/.test(u)));
  assert.ok(cheap.scope.skipped.some((s) => s.id === 'evidence' && /--url/.test(s.why)));
  assert.match(cheap.scope.note, /No browser ran/);
  const browser = buildReport({ tier: 'browser', url: 'http://127.0.0.1:8788' });
  assert.ok(!browser.scope.skipped.some((s) => s.id === 'evidence'));
  assert.ok(browser.scope.skipped.some((s) => s.id === 'drawn-checks' && /--with/.test(s.why)));
});

test('one unmeasured source keeps the overall verdict from passing', () => {
  const results = Object.fromEntries(applicableSources({ tier: 'cheap' }).map((s) => [s, { verdict: 'pass' }]));
  const report = buildReport({ tier: 'cheap', results });
  assert.equal(report.gates.Accurate.verdict, 'pass');
  assert.equal(report.rows.Useful.verdict, 'unmeasured');
  assert.equal(report.overall, 'incomplete');
});

test('a review card can judge a row, but a failed check still wins', () => {
  const card = { reviewer: 'test card', rows: { Useful: { verdict: 'pass', worst: 'rider answered it' } } };
  const judged = buildReport({ tier: 'cheap', results: {}, card });
  assert.equal(judged.rows.Useful.verdict, 'pass');
  assert.equal(judged.rows.Useful.from, 'card');
  const capped = buildReport({ tier: 'cheap', results: { a11y: { verdict: 'fail', worst: 'no focus ring' } }, withSources: [], card });
  assert.equal(capped.rows.Phone.verdict, 'unmeasured', 'a11y is not applicable in the cheap tier');
  const browser = buildReport({ tier: 'browser', results: { a11y: { verdict: 'fail', worst: 'no focus ring' } }, card });
  assert.equal(browser.rows.Phone.verdict, 'fail');
});

test('the command exits nonzero on a failed gate or a missed pin, and zero otherwise', () => {
  const clean = buildReport({ tier: 'cheap', results: { 'sheet-audit': { verdict: 'pass' } } });
  assert.equal(exitCodeFor(clean), 0, 'an incomplete report alone is not a failure');
  assert.equal(exitCodeFor(buildReport({ tier: 'cheap', results: { 'sheet-audit': { verdict: 'fail' } } })), 1);
  assert.equal(exitCodeFor(clean, { 'data-families': { verdict: 'pass', detail: { pins: { missed: 1, raised: 0 } } } }), 1);
  assert.equal(exitCodeFor(clean, { 'data-families': { verdict: 'pass', detail: { pins: { missed: 0, raised: 1 } } } }), 1);
  assert.equal(exitCodeFor(clean, { 'data-families': { verdict: 'pass', detail: { pins: { missed: 0, raised: 0 } } } }), 0);
});

test('the unit-test counts are read from either node:test summary', () => {
  assert.deepEqual(testCounts('# tests 12\n# pass 10\n# fail 2\n'), { pass: 10, fail: 2, total: 12 });
  assert.deepEqual(testCounts('ℹ tests 3\nℹ pass 3\nℹ fail 0\n'), { pass: 3, fail: 0, total: 3 });
  assert.equal(testCounts('no summary here'), null);
});

test('run.mjs and evaluate.mjs share one unmeasured list', () => {
  const source = fs.readFileSync(path.join(REPO, 'qa/evaluation/run.mjs'), 'utf8');
  assert.match(source, /unmeasured: limitsFor\(\)/);
  assert.doesNotMatch(source, /independent GTFS truth/);
  assert.deepEqual(limitsFor(), ['independent GTFS truth', 'blind rider task success and completion time', 'physical-phone performance and assistive technology', 'complete rendered contrast and label association', 'visual judgment of all rubric rows', 'all locations and motion frames']);
  assert.deepEqual(buildReport({ tier: 'cheap' }).limits, limitsFor());
});

test('clean scratch build passes the accurate gate; one deleted station flips it to fail', async () => {
  const dir = makeBuild();
  const out = path.join(dir, 'out');
  try {
    const clean = await RUNNERS['sheet-audit']({ out, dataRoot: dir });
    assert.equal(clean.verdict, 'pass', clean.worst);
    assert.equal(buildReport({ tier: 'cheap', results: { 'sheet-audit': clean } }).gates.Accurate.verdict, 'unmeasured', 'the other accurate checks still did not run');

    // Delete one station's mark from the shipped drawing, as a corrupted build would.
    const file = path.join(dir, 'sheet-4.geojson');
    const sheet = JSON.parse(fs.readFileSync(file, 'utf8'));
    const kept = sheet.features.filter((f) => !(f.properties.kind === 'station' && f.properties.shape !== 'name' && f.properties.id === 's1'));
    assert.equal(kept.length, sheet.features.length - 1);
    write(dir, 'sheet-4.geojson', { ...sheet, features: kept });

    const corrupted = await RUNNERS['sheet-audit']({ out, dataRoot: dir });
    assert.equal(corrupted.verdict, 'fail');
    assert.match(corrupted.worst, /missing-station/);
    const report = buildReport({ tier: 'cheap', results: { 'sheet-audit': corrupted } });
    assert.equal(report.gates.Accurate.verdict, 'fail');
    assert.equal(report.overall, 'fail');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the shipped build has no gating audit finding, and one deleted station adds one', { skip: !hasRealData && 'public/data is not in this checkout (DESIGN.md, Rule 2)' }, async () => {
  const dir = scratch();
  try {
    for (const name of fs.readdirSync(realData)) {
      if (!/^(stations|routes|sheet-[\d.]+)\.geojson$/.test(name)) continue;
      if (name === 'sheet-4.geojson') continue;
      fs.symlinkSync(path.join(realData, name), path.join(dir, name));
    }
    const sheet4 = JSON.parse(fs.readFileSync(path.join(realData, 'sheet-4.geojson'), 'utf8'));
    write(dir, 'sheet-4.geojson', sheet4);
    const clean = auditData({ dataRoot: dir });
    assert.equal(clean.gating.length, 0, clean.gating.slice(0, 2).map((f) => `${f.kind}: ${f.detail}`).join('; '));
    assert.ok(clean.findings.every((f) => !isGating(f.kind)), 'only diagnostics remain');

    const marks = {};
    for (const f of sheet4.features) if (f.properties.kind === 'station' && f.properties.shape !== 'name') marks[String(f.properties.id)] = (marks[String(f.properties.id)] ?? 0) + 1;
    const single = Object.keys(marks).find((id) => marks[id] === 1);
    const victim = sheet4.features.find((f) => f.properties.kind === 'station' && f.properties.shape !== 'name' && String(f.properties.id) === single);
    assert.ok(victim, 'the shipped build draws a station mark with one platform');
    write(dir, 'sheet-4.geojson', { ...sheet4, features: sheet4.features.filter((f) => f !== victim) });
    const corrupted = auditData({ dataRoot: dir });
    assert.ok(corrupted.gating.some((f) => ['missing-station', 'missing-name'].includes(f.kind)), corrupted.gating.map((f) => f.kind).join(', '));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
