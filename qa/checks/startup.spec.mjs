import { readFile } from 'node:fs/promises';
import { test, expect } from './quiet-fixture.mjs';
import { TOO_OLD, RELOAD, NO_WEBGL, RTD_SITE_URL } from '../../public/js/sheets/startup.js';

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
      case '/js/sheets/first.js': return route.fulfill({ contentType: 'text/javascript', body: entry });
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

// #548: a browser with no WebGL (MapLibre's GPUInitializationError from its
// _setupPainter) must not be told to reload — that cannot give it a graphics
// context. The message says the map needs WebGL/graphics acceleration and
// links to RTD's own schedules, which still work in such a browser.
test('a WebGL creation failure says the map needs WebGL and links to RTD’s schedules', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await serve(page, "const e = new Error('WebGL2 is required to display this map.'); e.name = 'GPUInitializationError'; throw e;");
  const status = page.locator('#loading[role="status"]');
  await expect(status).toContainText(NO_WEBGL);
  await expect(status).not.toContainText('Reload the page');
  await expect(status.locator('a')).toHaveAttribute('href', RTD_SITE_URL);
  await expect(status.locator('a')).toHaveText('rtd-denver.com');
  await expect(status).toHaveCSS('white-space', 'normal');
  const box = await status.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(12);
  expect(box.x + box.width).toBeLessThanOrEqual(378);
  await expect(page.locator('#sketch')).toBeHidden();
});

// The same ending reached through the probe: the startup failure itself does
// not name WebGL, but a fresh canvas gets no webgl2 context either, so a
// reload still cannot help and the message is the no-WebGL one.
test('a startup failure with no webgl2 context available says the map needs WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return kind === 'webgl2' ? null : getContext.call(this, kind, ...rest);
    };
  });
  await serve(page, 'throw new Error("Could not start");');
  const status = page.locator('#loading[role="status"]');
  await expect(status).toContainText(NO_WEBGL);
  await expect(status.locator('a')).toHaveAttribute('href', RTD_SITE_URL);
});

test('a successful import leaves the loading status to the map', async ({ page }) => {
  await serve(page, 'window.sheetsMap = {};');
  await page.waitForFunction(() => Boolean(window.sheetsMap));
  await expect(page.locator('#loading')).toHaveText('Loading…');
  await expect(page.locator('#sketch')).toBeVisible();
});
