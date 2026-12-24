// The check run after a relay deploy (docs/upkeep.md, "Deploy the Live relay").
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { message, tick } from '../public/js/realtime.js';
import { pollWatcher } from '../scripts/relay-check.mjs';

const T = 1_798_000_000_000;
const row = ['6001', '15', 't', 0, -105, 39.7, 0, T / 1000, null, '', null, null];
const state = (at, more = {}) => ({ seq: 5, at, vehicles: { at: at / 1000, list: [row] }, alerts: null, alertsAt: at, problem: null, ...more });

test('the relay check waits for a good vehicle poll made after it began', () => {
  const good = pollWatcher(T);
  assert.equal(good(message(state(T - 40_000), 'snapshot')), false, 'stored positions from before the deploy');
  assert.equal(good(tick(state(T + 2_000))), true, 'a poll that found nothing new is still a poll');
  const failed = { feeds: ['vehicles'], since: T };
  assert.equal(pollWatcher(T)(message(state(T + 2_000, { problem: failed }), 'snapshot')), false, 'RTD could not be read');
  assert.equal(pollWatcher(T)(message(state(T + 2_000, { vehicles: null }), 'snapshot')), false, 'no vehicles');
});
