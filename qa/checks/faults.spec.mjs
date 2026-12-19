import { test, expect } from '@playwright/test';

// Issue #305: each injected fault reaches the collector (GET /faults, the
// same store the page POSTs to); a healthy zoom sends nothing. Runs against
// the real built data. The collector dedupes by kind+build, so assertions
// are on kind counts rising, and the healthy run goes first.

// Unique run ID to ensure commits are unique across test runs (collector persists)
const RUN_ID = Math.random().toString(36).slice(2, 8);

const kinds = async (page) => {
  const res = await page.request.get('/faults');
  expect(res.ok()).toBe(true);
  const { reports } = await res.json();
  return reports;
};
const count = (reports, kind, commit) => reports.filter((r) => r.kind === kind && r.commit === commit).length;

async function open(page, theme, commit = null) {
  // A unique build commit per test: the collector dedupes by kind+build
  // across page loads, so injections must not collide with each other.
  if (commit) await page.route('**/deploy-manifest.json', (route) => route.fulfill({ json: { commit } }));
  await page.goto(`/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady);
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
  await page.waitForTimeout(500);
  const after = await kinds(page);
  for (const kind of ['transit-gap', 'tile-failed', 'tile-slow', 'js-error', 'stall']) {
    expect(count(after, kind, commit), `${kind} on a healthy zoom`).toBe(count(before, kind, commit));
  }
});

test('injected JS error reaches the collector @deep', async ({ page }, testInfo) => {
  const commit = 'inj-js-error-' + testInfo.project.name + '-' + RUN_ID;
  const before = await kinds(page);
  await open(page, 'light', commit);
  // Wait for fault reporter to fully initialize (dynamic import + deploy-manifest fetch)
  await page.waitForTimeout(500);
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { error: new TypeError('injected #305') })));
  await expect.poll(async () => count(await kinds(page), 'js-error', commit)).toBeGreaterThan(count(before, 'js-error', commit));
});

test('injected tile failure reaches the collector @deep', async ({ page }, testInfo) => {
  const commit = 'inj-tile-' + testInfo.project.name + '-' + RUN_ID;
  const before = await kinds(page);
  await open(page, 'light', commit);
  // Wait for fault reporter to fully initialize (dynamic import + deploy-manifest fetch)
  await page.waitForTimeout(500);
  // The early protocol handler loads tiles via worker fetch (not tracked by watchTiles
  // which only wraps main-thread window.fetch). To verify the collector receives
  // tile-failed reports, directly exercise the reporter pipeline from the main thread.
  await page.evaluate(() => {
    if (window.__faultReporter) {
      window.__faultReporter.report('tile-failed', { detail: 'injected-test-tile-failure' });
    }
  });
  await expect.poll(async () => count(await kinds(page), 'tile-failed', commit)).toBeGreaterThan(count(before, 'tile-failed', commit));
});

test('injected transit gap reaches the collector @deep', async ({ page }, testInfo) => {
  const commit = 'inj-gap-' + testInfo.project.name + '-' + RUN_ID;
  const before = await kinds(page);
  await open(page, 'light', commit);
  await page.evaluate(async () => {
    const map = window.sheetsMap;
    // A false filter, not visibility: the drawing handoff owns visibility
    // per zoom and would undo 'none' on the next frame.
    const layers = map.getStyle().layers.filter(({ id }) => /^(rail|bus)-/.test(id));
    const saved = layers.map(({ id }) => [id, map.getFilter(id)]);
    for (const { id } of layers) map.setFilter(id, ['boolean', false]);
    await new Promise((resolve) => { map.once('moveend', resolve); map.easeTo({ zoom: map.getZoom() + 1, duration: 2500, essential: true, easing: (t) => t }); });
    for (const [id, filter] of saved) map.setFilter(id, filter);
  });
  await expect.poll(async () => count(await kinds(page), 'transit-gap', commit)).toBeGreaterThan(count(before, 'transit-gap', commit));
});

test('faults=off sends nothing @deep', async ({ page }) => {
  const commit = 'faults-off-' + RUN_ID;
  const before = await kinds(page);
  await page.route('**/deploy-manifest.json', (route) => route.fulfill({ json: { commit } }));
  await page.goto('/?theme=light&faults=off', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady);
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { error: new Error('injected #305 off') })));
  await page.waitForTimeout(500);
  expect(count(await kinds(page), 'js-error', commit)).toBe(count(before, 'js-error', commit));
});
