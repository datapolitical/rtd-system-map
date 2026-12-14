import { chromium } from 'playwright';
import fs from 'node:fs';
const out = process.argv[2] || 'qa/.scratch/issue568/before';
fs.mkdirSync(out, { recursive: true });
const places = {
  boulder: { lon: -105.27653, lat: 40.01703 },
  civic: { lon: -104.9868, lat: 39.74106 },
  union: { lon: -105.0018, lat: 39.7543 },
};
const zooms = [12.5, 13, 13.5, 14];
const browser = await chromium.launch({ browserName: 'chromium' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
for (const theme of ['light', 'dark']) {
  for (const [name, at] of Object.entries(places)) {
    for (const z of zooms) {
      const url = `http://127.0.0.1:8788/?theme=${theme}#${z}/${at.lat}/${at.lon}`;
      await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => console.log('goto', e.message));
      await page.waitForTimeout(2500);
      const file = `${out}/${name}-${theme}-z${z}.png`;
      await page.screenshot({ path: file });
      console.log(file);
    }
  }
}
await browser.close();
