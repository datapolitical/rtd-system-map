// Design-round captures for #387: street names, stop direction and landmarks at street level, on
// real built data, phone size, light and dark, in Chromium (never WebKit).
// Needs `npm run dev` on 8788 from the checkout being captured (after `npm run build:data`).
// Usage: node mac-checks/zoomin-387/cap.mjs <outdir> [base-url]
// Files: <outdir>/<place>-z<zoom>-<theme>-<treatment>.png, treatment = now | street-a..c | dir-a..c | lm-a..c
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [out = 'qa/.scratch/zoomin-387', base = 'http://127.0.0.1:8788'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const phone = { ...devices['iPhone 14'], deviceScaleFactor: 2 }; delete phone.defaultBrowserType;
// Downtown Denver is the place in Chris's screenshots (16th to 19th St, Champa / Stout / California);
// Boulder's downtown; a suburban stop with a landmark beside it (Southlands, Aurora).
const places = {
  downtown: [39.7472, -104.9918],
  boulder: [40.0172, -105.2790],
  suburb: [39.6052, -104.7075],
  // Where landmarks are in frame: Civic Center (Art Museum, Mint, City-County Building) and Boulder's
  // campus and high school.
  civic: [39.7395, -104.9905],
  campus: [40.0100, -105.2725],
};
const wantPlaces = process.env.PLACES ? new Set(process.env.PLACES.split(',')) : null; // e.g. PLACES=civic,campus
const treatments = ['now', ...['street', 'dir', 'lm'].flatMap((k) => ['a', 'b', 'c'].map((v) => `${k}-${v}`))];
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null; // e.g. ONLY=now,street-a
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['dark', 'light']) {
  const ctx = await b.newContext({ ...phone, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  for (const [place, [la, lo]] of Object.entries(places).filter(([p]) => !wantPlaces || wantPlaces.has(p))) for (const z of [15, 16, 17]) for (const t of treatments) {
    if (only && !only.has(t)) continue;
    const [k, v] = t.split('-');
    const query = t === 'now' ? '' : `&${k}=${v}`;
    await page.goto(`${base}/?theme=${theme}&qa=${place}${z}${t}${query}#${z}/${la}/${lo}`);
    await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 });
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60000 });
    await page.screenshot({ path: `${out}/${place}-z${z}-${theme}-${t}.png` });
    console.log(theme, place, z, t);
  }
  if (errors.length) console.log(`console errors (${theme}):`, [...new Set(errors)].slice(0, 8));
  await ctx.close();
}
await b.close();
