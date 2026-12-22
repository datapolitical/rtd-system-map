import { checkURL } from '../../scripts/lib/ports.mjs';
// A page opened the way the checks' fixture opens one, for scripts outside
// Playwright Test (the sweep, probes): headless Chromium with software GL
// (never WebKit: see qa/playwright.config.mjs), an iPhone 14 viewport, the
// map exposed as window.__map, Live off, the detectors' helpers installed.
import { chromium, devices } from '@playwright/test';
import { install } from './detect.mjs';
import { stubAnalytics } from './analytics.mjs';
import { quietFaults } from './faults.mjs';
import { mapPath } from './where.mjs';
import { assertTransitRendered } from './transit-guard.mjs';

export const BASE = checkURL();
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

export const launch = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

export async function open(browser, theme, v, { base = BASE, transit = true } = {}) {
  const context = await browser.newContext({ ...phone, colorScheme: theme, baseURL: base });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubAnalytics(page);
  await page.route('**/js/main.js', async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace('loadWhenNeeded(map);', 'window.__map=map;loadWhenNeeded(map);');
    await route.fulfill({ response: res, body });
  });
  await page.addInitScript(() => localStorage.setItem('live', 'off'));
  await quietFaults(page);
  await page.goto(`${await mapPath(base)}#${v.zoom}/${v.lat}/${v.lon}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__map), null, { timeout: 60_000 });
  await page.waitForFunction(() => window.__map.loaded(), null, { timeout: 60_000 }).catch(() => {});
  await install(page);
  // A capture with no transit is not evidence (qa/lib/transit-guard.mjs); opt out only for a page that is deliberately not the map.
  if (transit) await assertTransitRendered(page, { label: `open ${theme} z${v.zoom}` });
  return { context, page, errors };
}
