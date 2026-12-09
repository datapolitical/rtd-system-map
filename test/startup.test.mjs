import test from 'node:test';
import assert from 'node:assert/strict';
import { startupFailure, TOO_OLD, RELOAD } from '../public/js/sheets/startup.js';

// The startup module's own parse never fails in Node, so the detection is
// exercised through the error it keys on: a SyntaxError from a dynamic import
// means the browser couldn't parse the map (too old), anything else is transient.
test('a parse failure says the browser is too old to run the map', () => {
  assert.equal(startupFailure(new SyntaxError("Unexpected token '{'")), TOO_OLD);
});

test('a network or runtime failure asks the rider to reload', () => {
  assert.equal(startupFailure(new TypeError('Failed to fetch dynamically imported module')), RELOAD);
  assert.equal(startupFailure(new Error('Could not start')), RELOAD);
});

test('the messages say what happened and what to do, and differ from each other', () => {
  assert.match(TOO_OLD, /too old/);
  assert.match(TOO_OLD, /newer/);
  assert.match(RELOAD, /Reload the page/);
  assert.notEqual(TOO_OLD, RELOAD);
});
