// The Live relay can be deployed from GitHub (docs/upkeep.md, "Deploy from GitHub").
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { message, tick } from '../public/js/realtime.js';
import { pollWatcher } from '../scripts/relay-check.mjs';

const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
const job = (name) => workflow.slice(workflow.indexOf(`\n  ${name}:\n`) + 1).split(/\n(?=  \w+:\n)/)[0];

test('a deploy is started by hand, from main, and deploys the one thing chosen', () => {
  assert.match(workflow, /\non:\n  workflow_dispatch:\n    inputs:\n      target:\n/);
  assert.doesNotMatch(workflow, /^  (push|pull_request|schedule|workflow_run):/m);
  assert.match(workflow, /\n        options: \[map, relay\]\n        default: map\n/, 'a run started without a choice still deploys the map');
  assert.match(job('deploy'), /if: github\.ref == 'refs\/heads\/main' && inputs\.target == 'map'\n/);
  assert.match(job('relay'), /if: github\.ref == 'refs\/heads\/main' && inputs\.target == 'relay'\n/);
  assert.match(job('deploy'), /run: npm run deploy -- /);
  assert.doesNotMatch(job('deploy'), /deploy:live/);
  assert.match(job('relay'), /run: npm run deploy:live -- /);
  assert.doesNotMatch(job('relay'), /npm run deploy /);
});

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
