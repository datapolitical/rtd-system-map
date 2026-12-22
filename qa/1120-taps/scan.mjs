// #1120: find what is actually drawn, tap it, and read the card back.
// Usage: node qa/1120-taps/scan.mjs
// Serves public/ on PORT (8788), then scans station cameras at z14-16 for a drawn
// hall and a drawn stop group, taps each mark's middle, and asserts the card that
// opens is the one touched: a hall opens a usable card (routes or a station, and
// departures), a stop group opens its own name. Captures go to qa/.scratch/1120.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const out = path.join(import.meta.dirname, 'after');
fs.mkdirSync(out, { recursive: true });
const port = Number(process.env.PORT || 8788);
const server = spawn(process.execPath, [path.join(root, 'qa/perf/serve-range.mjs'), path.join(root, 'public'), String(port)], { stdio: ['ignore', 'ignore', 'ignore'] });
const stop = () => { try { server.kill('SIGTERM'); } catch {} };
process.on('exit', stop);
await new Promise((r) => setTimeout(r, 1000));

const gl = process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ headless: true, args: gl });
const base = `http://127.0.0.1:${port}`;
const fails = [];
const ok = (name, pass, detail = '') => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); if (!pass) fails.push(`${name}: ${detail}`); };

const stations = (await (await fetch(`${base}/data/directory.json`)).json()).stations ?? [];
const cameras = [];
for (const z of [14, 15, 16]) for (const s of stations.slice(0, 22)) if (s.at) cameras.push({ z, lon: s.at[0], lat: s.at[1] });
cameras.push({ z: 13, lon: -104.9868, lat: 39.74106 }, { z: 14, lon: -105.00055, lat: 39.75308 });

const centreOf = (f) => {
  const g = f.geometry;
  if (g.type === 'Point') return g.coordinates;
  const pts = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates.flat(2) : g.type === 'LineString' ? g.coordinates : g.coordinates.flat();
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};

const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'light' });
const page = await ctx.newPage();
const ready = async () => {
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.isStyleLoaded(), null, { timeout: 60000 });
  await page.waitForFunction(() => window.sheetsMap?.areTilesLoaded?.(), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(900);
};

let hall = null, group = null;
for (const cam of cameras) {
  if (hall?.fallback && group) break;
  await page.goto(`${base}/?lang=en#${cam.z}/${cam.lat}/${cam.lon}`, { waitUntil: 'domcontentloaded' });
  await ready();
  const found = await page.evaluate(() => {
    const m = window.sheetsMap;
    const all = m.queryRenderedFeatures();
    const mid = (f) => {
      const g = f.geometry;
      if (g.type === 'Point') return g.coordinates;
      const pts = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates.flat(2) : g.type === 'LineString' ? g.coordinates : g.coordinates.flat();
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    };
    const box = m.getContainer().getBoundingClientRect();
    const usable = (f) => { const p = m.project(mid(f)); return p.x > 30 && p.y > 120 && p.x < box.width - 30 && p.y < box.height - 220; };
    const at = (f) => { const p = m.project(mid(f)); return { x: p.x, y: p.y }; };
    const nameMarks = all.filter((f) => /^station-\d/.test(f.layer.id) && f.properties.shape === 'name');
    const halls = all.filter((f) => /^hall-\d/.test(f.layer.id) && f.layer.type === 'fill' && usable(f))
      .map((f) => ({ ...at(f), name: f.properties.name, station: f.properties.station,
        fallback: !nameMarks.some((n) => String(n.properties.id) === String(f.properties.station)) }));
    const g = all.find((f) => /^group-stop-\d/.test(f.layer.id) && f.properties.name && usable(f));
    return { hall: halls.find((h) => h.fallback) ?? halls[0] ?? null, group: g ? { ...at(g), name: g.properties.name } : null };
  });
  if (found.hall && (!hall || (found.hall.fallback && !hall.fallback))) hall = { ...found.hall, cam };
  group ??= found.group ? { ...found.group, cam } : null;
}
ok('a hall is drawn somewhere in the scanned views', Boolean(hall), JSON.stringify(hall?.name));
ok('a stop group is drawn somewhere in the scanned views', Boolean(group), JSON.stringify(group?.name));

async function tapAndRead(target, shot) {
  await page.goto(`${base}/?lang=en#${target.cam.z}/${target.cam.lat}/${target.cam.lon}`, { waitUntil: 'domcontentloaded' });
  await ready();
  await page.touchscreen.tap(target.x, target.y);
  await page.waitForTimeout(1200);
  await page.waitForFunction(() => {
    const dep = document.querySelector('#card .departures');
    return dep && !dep.hidden && !/Loading/.test(dep.textContent);
  }, null, { timeout: 10000 }).catch(() => {});
  await page.screenshot({ path: path.join(out, shot) });
  return page.evaluate(() => {
    const c = document.querySelector('#card');
    const dep = c.querySelector('.departures');
    return { hidden: c.hidden, title: c.querySelector('#card-title')?.textContent ?? '', routeChips: c.querySelectorAll('button[data-route]').length,
      departures: dep && !dep.hidden ? dep.textContent.replace(/\s+/g, ' ').trim().slice(0, 120) : null };
  });
}

if (hall) {
  const card = await tapAndRead(hall, 'scan-hall-tap.png');
  ok('hall tap opens a card', !card.hidden, JSON.stringify(card));
  ok('hall card names the hall', card.title.length > 0, card.title);
  ok('hall card is not a dead end (routes or a station line)', card.routeChips > 0, `${card.routeChips} chips`);
  ok('hall card lists departures', Boolean(card.departures) && !/no departures|Loading/i.test(card.departures), card.departures ?? 'none');
}

if (group) {
  const card = await tapAndRead(group, 'scan-group-tap.png');
  ok('stop-group tap opens its own card', !card.hidden && card.title === group.name, `${group.name} -> ${card.title}`);
}

await ctx.close();
await browser.close();
stop();
if (fails.length) { console.error(`FAILED:\n${fails.join('\n')}`); process.exit(1); }
console.log('hall and stop-group checks passed');
