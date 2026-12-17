// #331 after-capture verdict: a kept end is judged from the station rows the
// capture reads after settling, not from the settle poll (which does not ask
// for them). Before the fix, Colfax was marked pass:false while its end was
// correctly kept 363 px from the station name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, judgeAfterRows } from '../qa/331-route-ends/verdict.mjs';

// Colfax z16 on route 15's other end: the end is kept and the station name sits
// 363 px away (sheet-4; 364 px on sheet-3.5), outside both product radii.
const colfax = { expect: { kind: 'kept', end: 'Colfax', station: 'Colfax', distPx: 363 } };
const settled = { renderedEnds: ['Colfax Station'], near: [], stations: 13 };
const rowsState = { rows: [{ end: 'Colfax Station', stationText: 'Colfax', src: 'sheet-4', distPx: 363 }] };

test('red: judging the settle state alone fails Colfax (the harness false negative)', () => {
  const verdict = judge(colfax, settled);
  assert.equal(verdict.kept, true, 'the end is kept');
  assert.equal(verdict.nearestStation, null, 'but no station row was read');
  assert.equal(verdict.pass, false, 'the old harness failed here, on the harness not the map');
});

test('green: judging the rows read after settling keeps Colfax at 363 px', async () => {
  let askedForRows = null;
  const read = async (rows) => { askedForRows = rows; return rowsState; };
  const { verdict, rowsState: dbg } = await judgeAfterRows(colfax, settled, read);
  assert.equal(askedForRows, true, 'the capture asks for rows before it judges');
  assert.equal(dbg.rows[0].distPx, 363);
  assert.equal(verdict.nearestStation.distPx, 363);
  assert.equal(verdict.pxOk, true);
  assert.equal(verdict.pass, true);
});

test('the same rows still fail when the station name is inside the radii', async () => {
  const read = async () => ({ rows: [{ stationText: 'Colfax', distPx: 40 }] });
  const { verdict } = await judgeAfterRows(colfax, settled, read);
  assert.equal(verdict.pxOk, false);
  assert.equal(verdict.pass, false);
});

test('a dropped end passes only when it is gone', () => {
  const union = { expect: { kind: 'dropped', end: 'Union' } };
  assert.equal(judge(union, { renderedEnds: [] }).pass, true);
  assert.equal(judge(union, { renderedEnds: ['Union Station'] }).pass, false);
});
