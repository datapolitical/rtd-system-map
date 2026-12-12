// Journey questions: truth comes from the stations file, never from a mark's own lines; no station is asked twice; no ride from a station to itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { traceQuestions, namedStations, lineSet, isRight } from '../qa/screen/look/weekly.mjs';

const stations = [
  { id: 89, name: 'Union Station Transit Center', label: 'Union Station', lines: 'A B C N', tick: 1 },
  { id: 221, name: 'Denver Airport Station', label: 'Denver Airport', lines: 'A', tick: 2 },
  { id: 256, name: 'Eastlake / 124th Ave', label: 'Eastlake / 124th Ave', lines: 'N', tick: 1 },
];
const rec = { id: 'v', theme: 'dark',
  marks: [{ cls: 'station', id: 89, lines: 'A', box: [100, 100, 6, 6] }, { cls: 'station', id: 89, lines: 'N', box: [104, 100, 6, 6] }, { cls: 'station', id: 221, lines: 'A', box: [200, 100, 6, 6] }, { cls: 'station', id: 256, lines: 'N', box: [300, 100, 6, 6] }],
  labels: [{ cls: 'name', text: 'Union Stn', box: [90, 112, 40, 8] }, { cls: 'name', text: 'Denver Airport', box: [190, 112, 60, 8] }, { cls: 'name', text: 'Eastlake /\n124th Ave', box: [290, 112, 50, 16] }] };

test('names join to stations by name, one entry per station', () => {
  assert.deepEqual(namedStations(rec, stations).map((s) => s.station.id), [89, 221, 256]);
});
test('truth is the station file\'s lines, not the mark\'s', () => {
  const q = traceQuestions(rec, stations).find((x) => x.type === 'lines-at' && x.station === 'Union Stn');
  assert.equal(q.truth, 'A, B, C, N');
  const d = traceQuestions(rec, stations).find((x) => x.type === 'direct');
  assert.notEqual(d.station.split(' to ')[0], d.station.split(' to ')[1]);
});
test('scoring: line sets and yes/no', () => {
  const known = new Set(['A', 'B', 'C', 'N']);
  assert.deepEqual(lineSet('A, B, C and N lines.', known), ['A', 'B', 'C', 'N']);
  assert.ok(isRight({ type: 'lines-at', truth: 'A, B, C, N' }, 'The A, B, C and N lines', known));
  assert.ok(!isRight({ type: 'lines-at', truth: 'N' }, 'A, N', known));
  assert.ok(isRight({ type: 'direct', truth: 'yes, direct on N' }, 'Yes, on the N line', known));
  assert.ok(!isRight({ type: 'direct', truth: 'no, a change is needed' }, 'Yes, on A', known));
});
