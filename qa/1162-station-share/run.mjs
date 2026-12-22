// #1162: a link copied from an open station card reopens that card cold, in both themes,
// with the view unchanged; an unknown station id says so. Real built RTD data, Chromium at a
// phone's size. Before/after evidence comes from running it twice: once with `--old <sha>`
// (the first-frame bundle served from that commit) and once on the fix.
//
//   node qa/1162-station-share/run.mjs <base-url> <out-dir> [--old <sha>]
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { readView } from '../../public/js/sheets/address.js';

const BASE = process.argv[2] ?? 'http://127.0.0.1:8792/';
const OUT = process.argv[3] ?? 'qa/.scratch/1162';
const oldAt = process.argv.includes('--old') ? process.argv[process.argv.indexOf('--old') + 1] : null;
const ROOT = path.resolve(import.meta.dirname, '../..');
await mkdir(OUT, { recursive: true });

const oldFiles = new Map();
if (oldAt) {
  for (const file of ['public/js/sheets/first.js']) {
    oldFiles.set(file, execFileSync('git', ['show', `${oldAt}:${file}`], { cwd: ROOT, encoding: 'utf8' }));
  }
}

const directory = JSON.parse(await readFile(path.join(ROOT, 'public/data/directory.json'), 'utf8'));
const all = (directory.stations ?? []).filter((s) => s.served && s.at && s.lines).sort((a, b) => Number(a.id) - Number(b.id));
if (all.length < 10) throw new Error(`only ${all.length} served stations in the data`);
// Ten across the network, by position in the sorted list, so the same ten every run.
const STATIONS = Array.from({ length: 10 }, (_, i) => all[Math.round((i * (all.length - 1)) / 9)]);

const browser = await chromium.launch();
const rows = [];
const summary = { base: BASE, old: oldAt, stations: STATIONS.map((s) => ({ id: s.id, name: s.name })), rows };
const contextFor = async (theme) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: theme, serviceWorkers: 'block',
  });
  for (const [file, body] of oldFiles) {
    await context.route(`**/${file.replace('public/', '')}`, (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body }));
  }
  return context;
};
const ready = async (page, url) => {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsAll && window.sheetsMap
    && !window.sheetsMap.isMoving() && window.sheetsMap.isStyleLoaded() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60_000 });
  await page.waitForTimeout(250);
};
const markOf = (page, id) => page.evaluate((id) => {
  const m = window.sheetsMap;
  const layers = m.getStyle().layers.map((l) => l.id).filter((l) => l.startsWith('station-'));
  for (const layer of layers) {
    for (const f of m.queryRenderedFeatures({ layers: [layer] })) {
      if (String(f.properties.id) !== String(id) || !f.geometry?.coordinates) continue;
      const p = m.project(f.geometry.coordinates);
      const c = m.getContainer();
      if (p.x > 12 && p.y > 12 && p.x < c.clientWidth - 12 && p.y < c.clientHeight - 12) return [p.x, p.y];
    }
  }
  return null;
}, id);
const cardNow = (page) => page.evaluate(() => ({
  hidden: document.querySelector('#card').hidden,
  title: document.querySelector('#card-title')?.textContent ?? '',
}));
const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const viewOf = (page) => page.evaluate(() => ({ center: window.sheetsMap.getCenter().toArray(), zoom: window.sheetsMap.getZoom() }));
const viewMatches = (want, got) => {
  if (!want?.center) return false;
  const px = (512 * 2 ** want.zoom) / 360;
  return Math.abs(got.zoom - want.zoom) < 1e-6
    && Math.hypot((got.center[0] - want.center[0]) * px, (got.center[1] - want.center[1]) * px) < 2;
};

try {
  for (const theme of ['light', 'dark']) {
    const context = await contextFor(theme);
    const page = await context.newPage();
    for (const station of STATIONS) {
      const at = station.at;
      const viewUrl = `${BASE}?theme=${theme}#16/${at[1]}/${at[0]}`;
      const row = { theme, id: station.id, name: station.name };
      try {
        await ready(page, viewUrl);
        const point = await markOf(page, station.id);
        if (!point) throw new Error('station mark not on screen');
        await page.touchscreen.tap(...point);
        await page.waitForFunction(() => !document.querySelector('#card').hidden, null, { timeout: 10_000 });
        await page.waitForTimeout(300);
        const opened = await cardNow(page);
        row.opened = sameName(opened.title, station.name);
        row.openTitle = opened.title;
        await page.screenshot({ path: path.join(OUT, `open-${station.id}-${theme}.png`) });
        const link = page.url();
        row.link = link;
        row.linkHasStation = new URL(link).hash.includes(`/station/${station.id}`);
        const coldContext = await contextFor(theme);
        try {
          const cold = await coldContext.newPage();
          await ready(cold, link);
          let coldCard = await cardNow(cold);
          if (coldCard.hidden) {
            await cold.waitForFunction(() => !document.querySelector('#card').hidden, null, { timeout: 8_000 }).catch(() => {});
            coldCard = await cardNow(cold);
          }
          row.coldCard = !coldCard.hidden;
          row.coldTitle = coldCard.title;
          row.coldSame = !coldCard.hidden && sameName(coldCard.title, station.name);
          const got = await viewOf(cold);
          row.view = got;
          row.viewUnchanged = viewMatches(readView(new URL(link).hash), got);
          await cold.screenshot({ path: path.join(OUT, `cold-${station.id}-${theme}.png`) });
        } finally { await coldContext.close(); }
      } catch (e) {
        row.error = e.message;
      }
      rows.push(row);
      console.log(`${theme} ${station.id} ${station.name}: link=${row.linkHasStation ? 'station' : 'view only'} cold=${row.coldCard ? 'card' : 'no card'} view=${row.viewUnchanged ? 'same' : 'moved'}${row.error ? ` ERROR ${row.error}` : ''}`);
    }
    // An id the data does not have: the page must say so, not open a blank map.
    const unknown = { theme, id: 99999999, name: 'unknown station' };
    try {
      await ready(page, `${BASE}?theme=${theme}#16/39.7536/-105.00067/station/99999999`);
      let card = await cardNow(page);
      if (card.hidden) {
        await page.waitForFunction(() => !document.querySelector('#card').hidden, null, { timeout: 8_000 }).catch(() => {});
        card = await cardNow(page);
      }
      unknown.said = !card.hidden && /99999999/.test(card.title) && /isn’t on this map/.test(card.title);
      unknown.title = card.title;
      await page.screenshot({ path: path.join(OUT, `unknown-${theme}.png`) });
    } catch (e) { unknown.error = e.message; }
    rows.push(unknown);
    console.log(`${theme} unknown station: ${unknown.said ? 'said' : 'not said'}${unknown.error ? ` ERROR ${unknown.error}` : ''}`);
    await context.close();
  }
} finally {
  await browser.close();
  const done = rows.filter((r) => r.name !== 'unknown station');
  summary.passed = done.filter((r) => r.coldSame && r.viewUnchanged).length;
  summary.total = done.length;
  summary.unknownSaid = rows.filter((r) => r.name === 'unknown station' && r.said).length;
  await writeFile(path.join(OUT, 'results.json'), JSON.stringify(summary, null, 2));
  console.log(`${summary.passed}/${summary.total} station links reopen their card with the view unchanged; unknown said in ${summary.unknownSaid}/2 themes`);
}
