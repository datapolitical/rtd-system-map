import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { TOO_OLD, RELOAD } from '../../public/js/sheets/startup.js';

const [html, loadlog, startup] = await Promise.all([
  readFile(new URL('../../public/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../../public/js/loadlog.js', import.meta.url), 'utf8'),
  readFile(new URL('../../public/js/sheets/startup.js', import.meta.url), 'utf8'),
]);

// Serve the page under test with a stand-in module graph. The real map's built
// data is unnecessary for exercising the loader and a dependency's parse error.
async function serve(page, entry, vendor = 'export {};') {
  await page.route('**/*', (route) => {
    switch (new URL(route.request().url()).pathname) {
      case '/': return route.fulfill({ contentType: 'text/html', body: html });
      case '/js/sheets/main.js': return route.fulfill({ contentType: 'text/javascript', body: entry });
      case '/js/sheets/startup.js': return route.fulfill({ contentType: 'text/javascript', body: startup });
      case '/js/loadlog.js': return route.fulfill({ contentType: 'text/javascript', body: loadlog });
      case '/vendor/maplibre-gl.mjs': return route.fulfill({ contentType: 'text/javascript', body: vendor });
      default: return route.fulfill({ status: 404 });
    }
  });
  await page.goto('/');
}

test('a dependency parse error replaces the sketch with the too-old message', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await serve(page, "import '/vendor/maplibre-gl.mjs';", 'class {');
  const status = page.locator('#loading[role="status"]');
  await expect(status).toHaveText(TOO_OLD);
  await expect(status).toHaveCSS('white-space', 'normal');
  const box = await status.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(12);
  expect(box.x + box.width).toBeLessThanOrEqual(308);
  await expect(page.locator('#sketch')).toBeHidden();
});

test('a startup error the browser parsed asks the rider to reload', async ({ page }) => {
  await serve(page, 'throw new Error("Could not start");');
  await expect(page.locator('#loading')).toHaveText(RELOAD);
});

test('a successful import leaves the loading status to the map', async ({ page }) => {
  await serve(page, 'window.sheetsMap = {};');
  await page.waitForFunction(() => Boolean(window.sheetsMap));
  await expect(page.locator('#loading')).toHaveText('Loading…');
  await expect(page.locator('#sketch')).toBeVisible();
});
