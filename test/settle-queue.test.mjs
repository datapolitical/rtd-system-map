// The settling queue's schedule (#979, #1084): one step per idle callback, in
// order, and a step from an old view is dropped. A step that queues another
// must not run it in the same callback: that is how one task grows back into a
// settling's whole set of map queries.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSettleQueue } from '../public/js/sheets/settle-queue.js';

/** A schedule that records the callbacks it was given, run by hand. */
function manual() {
  const pending = [];
  return { schedule: (fn) => { pending.push(fn); return pending.length; }, pending, run: () => pending.shift()?.() };
}

test('one step runs per scheduled callback, in order, with one callback planned at a time', () => {
  const calls = [];
  const m = manual();
  const q = createSettleQueue({ schedule: m.schedule });
  q.enqueue(() => calls.push('a'));
  q.enqueue(() => calls.push('b'));
  assert.equal(m.pending.length, 1, 'the whole queue shares one planned callback');
  m.run();
  assert.deepEqual(calls, ['a']);
  assert.equal(m.pending.length, 1, 'the next step is planned after the first runs');
  m.run();
  assert.deepEqual(calls, ['a', 'b']);
  assert.equal(m.pending.length, 0);
});

test('a step queued while a step runs waits for the next callback', () => {
  const calls = [];
  const m = manual();
  const q = createSettleQueue({ schedule: m.schedule });
  q.enqueue(() => { calls.push('a'); q.enqueue(() => calls.push('b')); });
  m.run();
  assert.deepEqual(calls, ['a'], 'the new step did not run in the same task');
  assert.equal(m.pending.length, 1);
  m.run();
  assert.deepEqual(calls, ['a', 'b']);
});

test('a step from an old view is dropped, and a new view clears the queue', () => {
  const calls = [];
  const m = manual();
  let view = 1;
  const q = createSettleQueue({ schedule: m.schedule, view: () => view });
  q.enqueue(() => calls.push('old'));
  view = 2;
  m.run();
  assert.deepEqual(calls, [], 'the step was for the view the camera has left');
  q.enqueue(() => calls.push('keep'));
  q.clear();
  m.run();
  assert.deepEqual(calls, [], 'clear dropped the queued step');
});

test('enqueueing many steps before a callback still plans one callback', () => {
  const m = manual();
  const q = createSettleQueue({ schedule: m.schedule });
  for (let i = 0; i < 5; i++) q.enqueue(() => {});
  assert.equal(m.pending.length, 1);
  assert.equal(q.pending(), 5);
});
