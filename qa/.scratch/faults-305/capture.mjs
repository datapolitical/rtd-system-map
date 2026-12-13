import { chromium, devices } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const base = 'http://127.0.0.1:8788';
const outDir = 'qa/.scratch/faults-305';
const union = [-105.00067, 39.7536]; // Union Station from public/data/directory.json
await mkdir(outDir, { recursive: true });
const phone = { ...devices['iPhone 14'], browserName: 'chromium' };
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const log = [];

async function settled(page) {
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
  await page.waitForFunction(() => window.sheetsMap.loaded() && !window.sheetsMap.isMoving(), null, { timeout: 60000 });
  await page.waitForTimeout(700);
  await page.waitForFunction(() => window.sheetsMap.loaded() && !window.sheetsMap.isMoving(), null, { timeout: 60000 });
}

async function shot(name, theme, setup) {
  const context = await browser.newContext({ ...phone, colorScheme: theme });
  const page = await context.newPage();
  await page.goto(`${base}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
  await setup(page);
  await settled(page);
  const info = await page.evaluate(() => ({
    zoom: window.sheetsMap.getZoom(),
    centre: window.sheetsMap.getCenter().toArray(),
    loaded: window.sheetsMap.loaded(),
    moving: window.sheetsMap.isMoving(),
  }));
  const path = `${outDir}/${name}`;
  await page.screenshot({ path });
  const row = { path, theme, ...info };
  log.push(row);
  console.log(JSON.stringify(row));
  await context.close();
  return row;
}

try {
  // 1. Light phone at Union area, zoom 13.
  await shot('01-light-union-z13.png', 'light', async (page) => {
    await page.evaluate((centre) => window.sheetsMap.jumpTo({ center: centre, zoom: 13 }), union);
  });

  // 2. Dark phone, zoom 16 (same Union centre).
  await shot('02-dark-union-z16.png', 'dark', async (page) => {
    await page.evaluate((centre) => window.sheetsMap.jumpTo({ center: centre, zoom: 16 }), union);
  });

  // 3. Healthy zoom excursion (8.75 -> 16 -> back), then settled at Union z13.
  await shot('03-healthy-zoom-settled.png', 'light', async (page) => {
    await page.evaluate(async (centre) => {
      const map = window.sheetsMap;
      const go = (zoom, c) => new Promise((resolve) => {
        map.once('moveend', resolve);
        map.easeTo({ zoom, ...(c ? { center: c } : {}), duration: 1000, essential: true, easing: (t) => t });
      });
      await go(16);
      await go(8.75);
      await go(13, centre);
    }, union);
  });
} finally {
  await browser.close();
}
await writeFile(`${outDir}/capture-log.json`, JSON.stringify(log, null, 2));
console.log('LOG', JSON.stringify(log));
