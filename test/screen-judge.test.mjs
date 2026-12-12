import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreJudge, falseSentence } from '../qa/screen/look/judge.mjs';

const key = { a: { fault: true }, b: { fault: true }, c: { fault: true }, d: { fault: false }, e: { fault: false }, f: { fault: false } };

test('scoreJudge counts right, wrong and cannot tell apart; cannot tell is never right', () => {
  const answers = { a: { sentence: 'true' }, b: { sentence: 'false' }, c: { sentence: 'cannot tell' }, d: { sentence: 'false' }, e: { sentence: 'true' }, f: { sentence: 'cannot tell' } };
  assert.deepEqual(scoreJudge(key, answers), { n: 6, right: 2, wrong: 2, cannotTell: 2, unanswered: 0, caught: 1, faults: 3, rejected: 1, falseClaims: 3, accepted: 1, missed: 1 });
});

test('scoreJudge: an item with no answer is unanswered, not wrong', () => {
  const r = scoreJudge(key, { a: { sentence: 'true' } });
  assert.equal(r.unanswered, 5); assert.equal(r.right, 1); assert.equal(r.wrong, 0);
});

test('falseSentence swaps only the first quoted name', () => {
  assert.equal(falseSentence('"Alameda" is cut by the left edge.', 'Union\nStn'), '"Union Stn" is cut by the left edge.');
  assert.equal(falseSentence('50% is hidden.', 'X'), '50% is hidden.');
});
