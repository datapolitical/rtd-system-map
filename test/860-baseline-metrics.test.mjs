// Unit test for the 860 baseline metrics report generator
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'qa', '860-baseline-metrics');
const SCRIPT = path.join(TEST_DIR, 'generate-report.mjs');
const REPORT_OUT = path.join(TEST_DIR, 'REPORT.md');
const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');

test('generate-report.mjs runs without errors and produces a valid REPORT.md', async () => {
  // Check if the required data file exists (only available after build:data or in CI with live build)
  const letteringPlan = path.join(DATA_DIR, 'lettering-plan.json');
  try {
    await readFile(letteringPlan);
  } catch {
    console.log('Skipping: public/data/lettering-plan.json not found (run build:data or CI with live build)');
    return; // Skip test
  }
  
  // Run the script
  const { spawn } = await import('node:child_process');
  const child = spawn('node', [SCRIPT], { cwd: path.dirname(fileURLToPath(import.meta.url)) + '/..' });
  
  let stdout = '', stderr = '';
  child.stdout.on('data', d => stdout += d);
  child.stderr.on('data', d => stderr += d);
  
  const exitCode = await new Promise(resolve => child.on('close', resolve));
  assert.equal(exitCode, 0, `Script exited with code ${exitCode}: ${stderr}`);
  
  // Verify the report was created
  const report = await readFile(REPORT_OUT, 'utf8');
  assert.ok(report.length > 1000, 'Report should be substantial');
  
  // Verify required sections exist
  const requiredSections = [
    '## 1. Per-Station Side Changes and Their Reasons',
    '## 2. Visibility (Labels per Zoom)',
    '## 3. Text Changes (Wording Handovers)',
    '## 4. Distance Distributions and Maxima',
    '## 5. Street Contacts',
    '## 6. Across-Street Associations',
    '## 7. Selected-State Movement',
    '## 8. Transition Summary',
    '## 9. Street Names Lost Between Drawings',
    '## 10. Overlaps and Faults'
  ];
  
  for (const section of requiredSections) {
    assert.ok(report.includes(section), `Missing required section: ${section}`);
  }
  
  // Verify input commit and data stamp are recorded
  assert.ok(report.includes('**Input commit:**'), 'Input commit not recorded');
  assert.ok(report.includes('**Data stamp:**'), 'Data stamp not recorded');
  
  // Verify the report contains actual data (not empty tables)
  assert.ok(report.includes('| station-name:'), 'Station side changes not populated');
  assert.ok(report.match(/\| \d+\.\d+ \|/), 'Distance stats not populated');
  assert.ok(report.includes('route-list:'), 'Route list contacts not populated');
  assert.ok(report.includes('street-name:'), 'Street name associations not populated');
  assert.ok(report.includes('conditional'), 'Conditional labels not populated');
  
  console.log('Report validation passed');
});

test('report contains correct structure for distance statistics', async () => {
  try {
    await readFile(REPORT_OUT);
  } catch {
    console.log('Skipping: REPORT.md not found (generate-report.mjs not run)');
    return;
  }
  const report = await readFile(REPORT_OUT, 'utf8');
  
  // Check overall stats table
  assert.ok(report.includes('### Overall Move Statistics'), 'Overall stats section missing');
  assert.ok(report.includes('| Count |'), 'Count row missing');
  assert.ok(report.includes('| Max |'), 'Max row missing');
  assert.ok(report.includes('| Median |'), 'Median row missing');
  assert.ok(report.includes('| P90 |'), 'P90 row missing');
  assert.ok(report.includes('| P95 |'), 'P95 row missing');
  assert.ok(report.includes('| P99 |'), 'P99 row missing');
  
  // Check by-kind stats table
  assert.ok(report.includes('### By Kind'), 'By-kind stats section missing');
  assert.ok(report.includes('| route-list |'), 'route-list kind missing');
  assert.ok(report.includes('| station-name |'), 'station-name kind missing');
  assert.ok(report.includes('| street-name |'), 'street-name kind missing');
  
  // Check top moves per kind
  assert.ok(report.includes('### Top 10 Largest Moves Per Kind'), 'Top moves section missing');
  assert.ok(report.includes('#### route-list'), 'route-list top moves missing');
  assert.ok(report.includes('#### station-name'), 'station-name top moves missing');
  assert.ok(report.includes('#### street-name'), 'street-name top moves missing');
});

test('report visibility table has all 8 zooms', async () => {
  try {
    await readFile(REPORT_OUT);
  } catch {
    console.log('Skipping: REPORT.md not found (generate-report.mjs not run)');
    return;
  }
  const report = await readFile(REPORT_OUT, 'utf8');
  
  const zooms = ['8.75', '10', '11', '12', '13', '14', '15', '16'];
  for (const zoom of zooms) {
    assert.ok(report.includes(`| ${zoom} |`), `Zoom ${zoom} missing from visibility table`);
  }
});

test('report transition summary has all 7 transitions', async () => {
  try {
    await readFile(REPORT_OUT);
  } catch {
    console.log('Skipping: REPORT.md not found (generate-report.mjs not run)');
    return;
  }
  const report = await readFile(REPORT_OUT, 'utf8');
  
  const transitions = [
    '8.75 -> 10',
    '10 -> 11',
    '11 -> 12',
    '12 -> 13',
    '13 -> 14',
    '14 -> 15',
    '15 -> 16'
  ];
  
  for (const t of transitions) {
    assert.ok(report.includes(t), `Transition ${t} missing from summary`);
  }
});

test('report includes every street name the plan records as lost', async () => {
  try {
    await readFile(REPORT_OUT);
  } catch {
    console.log('Skipping: REPORT.md not found (generate-report.mjs not run)');
    return;
  }
  const report = await readFile(REPORT_OUT, 'utf8');
  // The losses are data-dependent (which street names give way changes with the
  // lettering), so read them from the plan the report is made from instead of
  // pinning two names.
  const plan = JSON.parse(await readFile(path.join(DATA_DIR, 'lettering-plan.json'), 'utf8'));
  const lost = plan.labels.filter((l) => l.loss);
  assert.ok(lost.length, 'the plan records at least one street name loss');
  for (const l of lost) assert.ok(report.includes(l.text), `${l.text} loss not reported`);
});
