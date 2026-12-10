import test from 'node:test';
import assert from 'node:assert/strict';
import { statusLine, STATUS_FADE_MS, STATUS_FADE_FALLBACK_MS } from '../public/js/live-status.js';

function harness({ reduced = false } = {}) {
  const classes = new Set(), pending = new Map();
  let changes = 0;
  const listeners = {};
  const element = { textContent: '', classList: {
    contains: (x) => classes.has(x), add: (...xs) => xs.forEach((x) => classes.add(x)), remove: (...xs) => xs.forEach((x) => classes.delete(x)),
  }, addEventListener: (type, fn) => { listeners[type] = fn; }, removeEventListener: (type) => { delete listeners[type]; } };
  const line = statusLine(element, { reduced: () => reduced, changed: () => changes++,
    later: (fn, ms) => { const id = {}; pending.set(id, { fn, ms }); return id; }, cancel: (id) => pending.delete(id),
  });
  return { line, element, classes, pending, listeners, changes: () => changes,
    finish: () => { const [id, job] = pending.entries().next().value; pending.delete(id); job.fn(); } };
}

test('the words and occupied space stay through the entire bubble fade', () => {
  const h = harness();
  h.line.set('Zoom in to see the trains.');
  assert.ok(h.classes.has('shown'));
  h.line.set('');
  assert.equal(h.element.textContent, 'Zoom in to see the trains.');
  assert.ok(h.classes.has('fading'), 'corner placement still reserves the bubble');
  assert.ok(!h.classes.has('shown'));
  assert.equal([...h.pending.values()][0].ms, STATUS_FADE_FALLBACK_MS);
  assert.ok(STATUS_FADE_FALLBACK_MS > STATUS_FADE_MS, 'the fallback cannot beat the CSS transition');
  h.line.set('');
  assert.equal(h.pending.size, 1, 'periodic refresh does not restart the fade');
  h.finish();
  assert.equal(h.element.textContent, '');
  assert.ok(!h.classes.has('fading'));
  assert.equal(h.changes(), 3, 'layout updates for appearance, fading and final clearance');
});

test('a failure can interrupt a fading hint without a late timer clearing the warning', () => {
  const h = harness();
  h.line.set('Zoom in to see the trains.');
  h.line.set('');
  h.line.set('Live positions aren’t loading right now.');
  assert.equal(h.pending.size, 0);
  assert.equal(h.element.textContent, 'Live positions aren’t loading right now.');
  assert.ok(h.classes.has('shown'));
  assert.ok(!h.classes.has('fading'));
  const before = h.changes();
  h.line.set('Live positions aren’t loading right now.');
  assert.equal(h.changes(), before, 'unchanged warnings do not trigger layout work');
});

test('opt-out and reduced motion clear immediately; disposal cancels a pending fade', () => {
  for (const reduced of [false, true]) {
    const h = harness({ reduced });
    h.line.set('Loading live positions…');
    h.line.set('', { immediate: !reduced });
    assert.equal(h.element.textContent, '');
    assert.equal(h.pending.size, 0);
  }
  const h = harness();
  h.line.set('Zoom in to see the trains.');
  h.line.set('');
  h.line.dispose();
  assert.equal(h.pending.size, 0);
});

test('clearing waits for transitionend, not the fallback timer', () => {
  const h = harness();
  h.line.set('Zoom in to see the trains.');
  h.line.set('');
  assert.equal(h.element.textContent, 'Zoom in to see the trains.');
  // A transitionend for some other property does not clear the words.
  h.listeners.transitionend({ propertyName: 'transform' });
  assert.equal(h.element.textContent, 'Zoom in to see the trains.');
  // The opacity transition ending does, and cancels the fallback timer.
  h.listeners.transitionend({ propertyName: 'opacity' });
  assert.equal(h.element.textContent, '');
  assert.ok(!h.classes.has('fading'));
  assert.equal(h.pending.size, 0, 'fallback timer cancelled');
  assert.equal(h.listeners.transitionend, undefined, 'listener removed');
});

test('interrupting a fade removes its transitionend listener', () => {
  const h = harness();
  h.line.set('Zoom in to see the trains.');
  h.line.set('');
  assert.ok(h.listeners.transitionend);
  h.line.set('Live positions aren’t loading right now.');
  assert.equal(h.listeners.transitionend, undefined);
  assert.equal(h.pending.size, 0);
});
