// Record the lost-tap probe (lost-tap-probe.json) from a running site.
//
//   PORT=8788 npm run dev            # in another shell
//   node qa/recall/stability/record-lost-tap.mjs [url] [out]
//
// Three quick taps on + while the step before is still animating, on the
// iPhone 14 profile with Chromium. Each tap logs the camera zoom when it landed
// and the zoom the page then asked for; the page's step rule should keep them
// one level apart. The stability tier replays the file (qa/recall/stability.mjs).
import fs from 'node:fs';
import { chromium, devices } from '@playwright/test';

const url = process.argv[2] ?? 'http://127.0.0.1:8788/?theme=dark#11.3/39.754/-105.0';
const out = process.argv[3] ?? new URL('./lost-tap-probe.json', import.meta.url).pathname;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const { defaultBrowserType, ...phone } = devices['iPhone 14'];
  const context = await browser.newContext({ ...phone, colorScheme: 'dark', serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap && !window.sheetsMap.isMoving(), null, { timeout: 90_000 });
  await page.evaluate(() => {
    const map = window.sheetsMap;
    window.__probe = { taps: [] };
    const ease = map.easeTo.bind(map);
    map.easeTo = (o, opts) => {
      window.__probe.taps.push({ at: Math.round(performance.now()), from: Math.round(map.getZoom() * 1000) / 1000, to: Math.round(o.zoom * 1000) / 1000 });
      return ease(o, opts);
    };
  });
  const box = await page.locator('#in').boundingBox();
  for (let i = 0; i < 3; i++) {
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(800);
  const probe = await page.evaluate(() => window.__probe);
  const was = JSON.parse(fs.readFileSync(out, 'utf8'));
  const doc = {
    about: was.about,
    commit: process.env.CHECK_BUILD_COMMIT ?? was.commit ?? null,
    recorded: new Date().toISOString().slice(0, 10),
    taps: probe.taps,
  };
  fs.writeFileSync(out, `${JSON.stringify(doc, null, 2)}\n`);
  console.log(JSON.stringify(doc));
} finally {
  await browser.close();
}
