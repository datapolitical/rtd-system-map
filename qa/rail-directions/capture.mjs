// Captures of the rail cards at a shared-track station, both themes, English and
// Spanish (#1197), at a phone's size. Run with the site's dev server up:
//
//   node qa/rail-directions/capture.mjs http://localhost:8792 [outDir] [stationId]
//
// The station is read from the built directory (the station with the most rail
// lines); nothing about the network is named here.
import { chromium } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const base = process.argv[2] ?? 'http://localhost:8792';
const out = path.resolve(process.argv[3] ?? 'qa/1197-rail-direction-words');
const wantStation = process.argv[4] ?? null;
mkdirSync(out, { recursive: true });
const directory = await (await fetch(`${base}/data/directory.json`)).json();
const rail = directory.routes.filter((r) => r.mode === 'rail');
const station = wantStation
  ? directory.stations.find((s) => String(s.id) === String(wantStation))
  : directory.stations.filter((s) => s.served)
    .map((s) => ({ s, lines: String(s.lines).split(' ').filter((l) => rail.some((r) => r.route === l)).length }))
    .sort((a, b) => b.lines - a.lines || a.s.name.localeCompare(b.s.name))[0].s;
const [lon, lat] = station.at;
const line = rail.find((r) => String(station.lines).split(' ').includes(r.route)) ?? rail[0];
console.log(`station ${station.id} ${station.label} (${station.lines}), route ${line.route}`);

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const size = { width: 390, height: 844 };
const views = [
  ['station', `#14/${lat.toFixed(5)}/${lon.toFixed(5)}/station/${station.id}`, '#card .departures'],
  ['route', `#13/${lat.toFixed(5)}/${lon.toFixed(5)}/rail/${encodeURIComponent(line.route)}`, '#card'],
];
for (const theme of ['light', 'dark']) {
  for (const lang of ['en', 'es']) {
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, colorScheme: theme, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const [name, hash, wait] of views) {
      await page.goto(`${base}/?theme=${theme}&lang=${lang}${hash}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.sheetsReady, null, { timeout: 90000 });
      await page.waitForSelector(wait, { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(1200);
      const file = path.join(out, `${name}-${station.id}-${theme}-${lang}.png`);
      await page.screenshot({ path: file });
      if (name === 'station') {
        const more = page.locator('#card button.all-departures');
        if (await more.count()) {
          await more.click();
          await page.waitForTimeout(600);
          await page.screenshot({ path: path.join(out, `station-all-${station.id}-${theme}-${lang}.png`) });
          const all = await page.evaluate(() => document.querySelector('#card .departures')?.innerText.replace(/\s+/g, ' ').trim() ?? '');
          console.log(`station-all-${station.id}-${theme}-${lang}.png: ${all.slice(0, 500)}`);
        }
      }
      const text = await page.evaluate(() => {
        const card = document.querySelector('#card');
        return card && !card.hidden ? card.innerText.replace(/\s+/g, ' ').trim() : '(no card)';
      });
      console.log(`${path.basename(file)}: ${text.slice(0, 500)}`);
    }
    if (errors.length) console.log(`page errors (${theme} ${lang}): ${errors.slice(0, 3).join(' | ')}`);
    await context.close();
  }
}
await browser.close();
console.log(`captures in ${path.relative(process.cwd(), out)}/`);
