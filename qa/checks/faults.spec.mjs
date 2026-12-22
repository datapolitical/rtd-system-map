import { test, expect } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';

// Issue #305: each injected fault reaches the collector (GET /faults, the
// same store the page POSTs to); a healthy zoom sends nothing. Runs against
// the real built data. The collector dedupes by kind+build, so assertions
// are on kind counts rising, and the healthy run goes first.

// Unique run ID to ensure commits are unique across test runs (collector persists)
const RUN_ID = Math.random().toString(36).slice(2, 8);

const BASE = 'http://localhost:8788';
const kinds = async (page) => {
  const res = await page.request.get(`${BASE}/faults`);
  expect(res.ok()).toBe(true);
  const { reports } = await res.json();
  return reports;
};
const count = (reports, kind, commit) => reports.filter((r) => r.kind === kind && r.commit === commit).length;

async function open(page, theme, commit = null) {
  // A unique build commit per test: the collector dedupes by kind+build
  // across page loads, so injections must not collide with each other.
  // The manifest answer is served from the page's own fetch and flags when
  // main.js asks for it: the commit is held in a closure there, so this is
  // the only signal that it is about to be set (a macrotask later).
  if (commit) {
    await page.addInitScript((c) => {
      const original = window.fetch;
      window.fetch = (input, options) => {
        const url = String(input?.url ?? input);
        if (!url.includes('/deploy-manifest.json')) return original(input, options);
        window.__manifestRequested = true;
        return Promise.resolve(new Response(JSON.stringify({ commit: c }),
          { status: 200, headers: { 'content-type': 'application/json' } }));
      };
    }, commit);
  }
  // The reporter loads after sheetsready (a dynamic import, then the build's
  // commit from deploy-manifest.json). Waiting for its global is the ready
  // signal for the watchers; waiting for the manifest request means the
  // commit's .then chain has run before a fault is injected.
  await page.goto(`${BASE}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady);
  if (commit) {
    await page.waitForFunction(() => window.__faultReporter);
    await page.waitForFunction(() => window.__manifestRequested);
  }
}

test('healthy zoom 8.75 to 16 and back sends no report @deep', async ({ page }, testInfo) => {
  const commit = 'healthy-' + testInfo.project.name + '-' + RUN_ID;
  const before = await kinds(page);
  await open(page, testInfo.project.use.colorScheme, commit);
  await page.evaluate(async () => {
    const map = window.sheetsMap;
    const go = (zoom) => new Promise((resolve) => { map.once('moveend', resolve); map.easeTo({ zoom, duration: 1000, essential: true, easing: (t) => t }); });
    await go(16); await go(8.75);
  });
  // Any report the zoom caused is posted asynchronously; a quiet network is
  // the signal that all of them have arrived.
  await page.waitForLoadState('networkidle');
  const after = await kinds(page);
  for (const kind of ['transit-gap', 'tile-failed', 'tile-slow', 'data-failed', 'js-error', 'stall']) {
    expect(count(after, kind, commit), `${kind} on a healthy zoom`).toBe(count(before, kind, commit));
  }
});

test('injected JS error reaches the collector @deep', async ({ page }, testInfo) => {
  const commit = 'inj-js-error-' + testInfo.project.name + '-' + RUN_ID;
  const before = await kinds(page);
  await open(page, 'light', commit);
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { error: new TypeError('injected #305') })));
  await expect.poll(async () => count(await kinds(page), 'js-error', commit)).toBeGreaterThan(count(before, 'js-error', commit));
});

test('injected tile failure reaches the collector @deep', async ({ page }, testInfo) => {
  const commit = 'inj-tile-' + testInfo.project.name + '-' + RUN_ID;
  const before = await kinds(page);
  // Every tile is loaded by the page's own fetch, through the map's "early"
  // protocol (main.js addProtocol('early')), and watchTiles wraps that same
  // fetch. Fail tiles there, after startup, so the real reporter sees a real
  // failed tile fetch; nothing is reported by hand.
  await page.addInitScript(() => {
    window.__failTiles = false;
    const original = window.fetch;
    window.fetch = (input, options) => {
      const url = String(input?.url ?? input);
      if (window.__failTiles && /\/tiles\//.test(url)) return Promise.reject(new TypeError('injected tile failure (#305)'));
      return original(input, options);
    };
  });
  await open(page, 'light', commit);
  await page.evaluate(() => {
    window.__failTiles = true;
    window.sheetsMap.easeTo({ zoom: window.sheetsMap.getZoom() + 0.5, duration: 500, essential: true });
  });
  await expect.poll(async () => count(await kinds(page), 'tile-failed', commit)).toBeGreaterThan(count(before, 'tile-failed', commit));
});

test('injected transit gap reaches the collector @deep', async ({ page }, testInfo) => {
  const commit = 'inj-gap-' + testInfo.project.name + '-' + RUN_ID;
  const before = await kinds(page);
  await open(page, 'light', commit);
  // The gap detector needs the base map actually drawn: it counts rendered
  // ground/label features and needs them above zero while transit is gone.
  // Injecting before the opening view has drawn reads as "nothing at all".
  await page.waitForFunction(() => {
    const map = window.sheetsMap;
    return map && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded();
  }, null, { timeout: 90_000 });
  await page.evaluate(async () => {
    const map = window.sheetsMap;
    // A false filter, not visibility: the drawing handoff owns visibility
    // per zoom and would undo 'none' on the next frame.
    const layers = map.getStyle().layers.filter(({ id }) => /^(rail|bus)-/.test(id));
    const saved = layers.map(({ id }) => [id, map.getFilter(id)]);
    for (const { id } of layers) map.setFilter(id, ['boolean', false]);
    // The transit gap detector requires 3 consecutive moving frames with gap
    // Use isMoving() to trigger the detector during the pan
    await new Promise((resolve) => { map.once('moveend', resolve); map.easeTo({ zoom: map.getZoom() + 1, duration: 5000, essential: true, easing: (t) => t }); });
    for (const [id, filter] of saved) map.setFilter(id, filter);
  });
  // The gap detector needs 3 consecutive moving frames with base>0 && rail+bus===0
  // Wait longer for the report to be posted
  await expect.poll(async () => count(await kinds(page), 'transit-gap', commit), { timeout: 60000 }).toBeGreaterThan(count(before, 'transit-gap', commit));
});

test('faults=off sends nothing @deep', async ({ page }) => {
  const commit = 'faults-off-' + RUN_ID;
  const before = await kinds(page);
  await page.route('**/deploy-manifest.json', (route) => route.fulfill({ json: { commit } }));
  await page.goto(`${BASE}/?theme=light&faults=off`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady);
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { error: new Error('injected #305 off') })));
  // No reporter is installed with faults off; networkidle is the quiet signal
  // that nothing was posted for this build.
  await page.waitForLoadState('networkidle');
  expect(count(await kinds(page), 'js-error', commit)).toBe(count(before, 'js-error', commit));
});
test('a blocked data file reaches the collector as data-failed, and not at all with the check switch @deep', async ({ page }, testInfo) => {
  // The failure #1183 saw: a data file blocked, reported like a tile. The
  // control proves the block is real; the second half proves the shared
  // switch the scripted checks set keeps it out of /faults entirely.
  const failures = async () => (await kinds(page)).filter((r) => r.kind === 'data-failed');
  const before = await failures();
  await page.route('**/data/departures/index.json', (route) => route.abort());
  const control = 'blocked-data-' + testInfo.project.name + '-' + RUN_ID;
  await open(page, 'light', control);
  await page.evaluate(() => fetch('/data/departures/index.json').catch(() => {}));
  await expect.poll(async () => (await failures()).length).toBeGreaterThan(before.length);
  const reported = (await failures()).find((r) => r.commit === control);
  expect(reported?.detail).toBe('data/departures/index.json');

  const quietBefore = (await failures()).length;
  await page.unroute('**/data/departures/index.json');
  await quietFaults(page);
  await page.goto(`${BASE}/?theme=light`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady);
  await page.route('**/data/departures/index.json', (route) => route.abort());
  await page.evaluate(() => fetch('/data/departures/index.json').catch(() => {}));
  // Long enough for a posted report to arrive, without waiting on the page's
  // own retries (a blocked file can keep the network busy, never idle).
  await page.waitForTimeout(1500);
  expect((await failures()).length, 'a scripted check sends nothing').toBe(quietBefore);
});
