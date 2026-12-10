import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkSite, markersFromIndexHtml, mergeSentState, parseSentState, siteTransition } from '../refresh/site-check.mjs';

const url = 'https://map.example.test/';
const html = '<!doctype html><div id="map"></div><div id="search"></div>';
const markers = markersFromIndexHtml(html);
const page = (body = html, status = 200) => async () => ({ ok: status >= 200 && status < 300, status, text: async () => body });

test('markers are derived from the built index.html', async () => {
  const built = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const derived = markersFromIndexHtml(built);
  assert.ok(derived.includes('id="map"'), 'derived markers include the map container');
  assert.ok(derived.length > 3);
  assert.deepEqual(markers, ['id="map"', 'id="search"']);
});

test('an answering page carrying every marker is up', async () => {
  assert.deepEqual(await checkSite({ url, markers, fetchImpl: page() }), { up: true });
});

test('non-200, a failed TLS/DNS lookup, and a marker-less page are all down', async () => {
  assert.equal((await checkSite({ url, markers, fetchImpl: page(html, 503) })).up, false);
  const dns = await checkSite({ url, markers, fetchImpl: async () => { throw new Error('getaddrinfo ENOTFOUND'); } });
  assert.equal(dns.up, false);
  assert.match(dns.reason, /ENOTFOUND/);
  const broken = await checkSite({ url, markers, fetchImpl: page('<html><body>deploy failed</body></html>') });
  assert.equal(broken.up, false);
  assert.match(broken.reason, /missing expected markers/);
});

test('alerts fire once per transition, never repeatedly while down or up', () => {
  assert.equal(siteTransition(undefined, false), 'down'); // first sighting, down
  assert.equal(siteTransition(false, false), 'down');
  assert.equal(siteTransition(true, false), null); // still down: no second alert
  assert.equal(siteTransition(true, true), 'recovered');
  assert.equal(siteTransition(false, true), null); // still up: no alert
  assert.equal(siteTransition(undefined, true), null);
});

test('a corrupt or non-object state file parses as no prior state, never throws', () => {
  assert.equal(parseSentState('{"key":"truncated'), null);
  assert.equal(parseSentState('not json at all'), null);
  assert.equal(parseSentState('"a string"'), null);
  assert.equal(parseSentState('null'), null);
  assert.deepEqual(parseSentState('{"site":{"down":true}}'), { site: { down: true } });
  // ...so a down site still alerts once from unknown state.
  assert.equal(siteTransition(parseSentState('garbage')?.site?.down, false), 'down');
});

test('state writes merge: a data-change record never clobbers site state, and vice versa', () => {
  const afterSite = mergeSentState({ key: 'abc', at: 't1' }, { site: { down: true } });
  assert.deepEqual(afterSite, { key: 'abc', at: 't1', site: { down: true } });
  const afterData = mergeSentState(afterSite, { key: 'def', at: 't2', changes: ['x'] });
  assert.deepEqual(afterData.site, { down: true });
  assert.equal(afterData.key, 'def');
});

test('the probe passes a timeout signal to fetch', async () => {
  let seen;
  await checkSite({ url, markers, fetchImpl: async (u, opts) => { seen = opts; return { ok: true, status: 200, text: async () => html }; } });
  assert.ok(seen.signal instanceof AbortSignal);
});
