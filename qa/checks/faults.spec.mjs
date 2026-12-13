import { test, expect } from '@playwright/test';

// Issue #305: each injected fault reaches the collector (GET /faults, the
// same store the page POSTs to); a healthy zoom sends nothing. Runs against
// the real built data. The collector dedupes by kind+build, so assertions
// are on kind counts rising, and the healthy run goes first.

const kinds = async (page) => {
  const res = await page.request.get('/faults');
  expect(res.ok()).toBe(true);
  const { reports } = await res.json();
  return reports;
};
const count = (reports, kind) => reports.filter((r) => r.kind === kind).length;

async function open(page, theme, commit = null) {
  // A unique build commit per test: the collector dedupes by kind+build
  // across page loads, so injections must not collide with each other.
  if (commit) await page.route('**/deploy-manifest.json', (route) => route.fulfill({ json: { commit } }));
  await page.goto(`/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady);
}

test('healthy zoom 8.75 to 16 and back sends no report @deep', async ({ page }, testInfo) => {
  const before = await kinds(page);
  await open(page, testInfo.project.use.colorScheme, 'healthy-' + testInfo.project.name);
  await page.evaluate(async () => {
    const map = window.sheetsMap;
    const go = (zoom) => new Promise((resolve) => { map.once('moveend', resolve); map.easeTo({ zoom, duration: 1000, essential: true, easing: (t) => t }); });
    await go(16); await go(8.75);
  });
  await page.waitForTimeout(500);
  const after = await kinds(page);
  for (const kind of ['transit-gap', 'tile-failed', 'tile-slow', 'js-error', 'stall']) {
    expect(count(after, kind), `${kind} on a healthy zoom`).toBe(count(before, kind));
  }
});

test('injected JS error reaches the collector @deep', async ({ page }, testInfo) => {
  const before = await kinds(page);
  await open(page, 'light', 'inj-js-error-' + testInfo.project.name);
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { error: new TypeError('injected #305') })));
  await expect.poll(async () => count(await kinds(page), 'js-error')).toBeGreaterThan(count(before, 'js-error'));
});

test('injected tile failure reaches the collector @deep', async ({ page }, testInfo) => {
  const before = await kinds(page);
  await page.route(/\/tiles\/(sheet|routes)-/, (route) => route.abort('failed'));
  await open(page, 'light', 'inj-tile-' + testInfo.project.name);
  await page.evaluate(() => { window.sheetsMap.easeTo({ zoom: window.sheetsMap.getZoom() + 0.5, duration: 500, essential: true }); });
  await expect.poll(async () => count(await kinds(page), 'tile-failed')).toBeGreaterThan(count(before, 'tile-failed'));
});

test('injected transit gap reaches the collector @deep', async ({ page }, testInfo) => {
  const before = await kinds(page);
  await open(page, 'light', 'inj-gap-' + testInfo.project.name);
  await page.evaluate(async () => {
    const map = window.sheetsMap;
    // A false filter, not visibility: the drawing handoff owns visibility
    // per zoom and would undo 'none' on the next frame.
    const layers = map.getStyle().layers.filter(({ id }) => /^(rail|bus)-/.test(id));
    const saved = layers.map(({ id }) => [id, map.getFilter(id)]);
    for (const { id } of layers) map.setFilter(id, ['boolean', false]);
    await new Promise((resolve) => { map.once('moveend', resolve); map.easeTo({ zoom: map.getZoom() + 0.4, duration: 800, essential: true, easing: (t) => t }); });
    for (const [id, filter] of saved) map.setFilter(id, filter);
  });
  await expect.poll(async () => count(await kinds(page), 'transit-gap')).toBeGreaterThan(count(before, 'transit-gap'));
});

test('faults=off sends nothing @deep', async ({ page }) => {
  const before = await kinds(page);
  await page.goto('/?theme=light&faults=off', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady);
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { error: new Error('injected #305 off') })));
  await page.waitForTimeout(500);
  expect(count(await kinds(page), 'js-error')).toBe(count(before, 'js-error'));
});
