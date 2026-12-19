// Are the line-letter chips at a multi-line station stacked on each other or
// laid out as a readable row? A probe after #924 reported Alameda at z10 dark
// with 7 chips (A B G N C E W) all at one screen point (minPair=0). This
// captures 4x crops around the stations on the live site, light and dark, and
// records the chip positions the #924 probe reads (qa/924-end-signs/probe.mjs:
// station point + `px` when `held`), next to the chips' own `px`/`em`.
// Stations come from the checked site's own stations.geojson: no RTD network
// fact is written down here.
// Run: node qa/alameda-chips/capture.mjs [--base https://map.chrisfnicholson.com]
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stubAnalytics } from '../lib/analytics.mjs';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { assertTransitDrawn } from '../journeys/prototype.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const BASE = (opt('--base') || process.env.LIVE_BASE || 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const VIEWPORT = { width: 390, height: 844 };
const DPR = 4;
const CROP = { width: 240, height: 120 };
// The exact view the #924 probe works at (qa/924-end-signs/probe.mjs).
const PROBE_CENTRE = [39.74, -104.99];
// The stations to look at, and the zooms for the one the probe flagged.
const WANTED = [
  { match: /^Alameda/, zooms: [9.5, 10, 10.5, 11] },
  { match: /^Union Station/, zooms: [10], dx: 45 },
  { match: /^I-25 \/ Broadway/, zooms: [10] },
  { match: /^Belleview/, zooms: [10] },
  { match: /^Dry Creek/, zooms: [10] },
];

const settled = (page) => page.waitForFunction(() => {
  const m = window.sheetsMap;
  return window.sheetsReady && m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
}, null, { timeout: 120_000, polling: 100 });

const transitCount = (page) => page.evaluate(() => {
  const map = window.sheetsMap;
  if (!map) return 0;
  const ids = map.getStyle().layers.map((l) => l.id)
    .filter((id) => /^(route-|rail-|bus-|transit-|sheet-|line-|stop-)/.test(id) && map.getLayer(id));
  return ids.length ? map.queryRenderedFeatures({ layers: ids }).length : 0;
}).catch(() => 0);

async function waitTransit(page) {
  let n = await transitCount(page);
  for (let waited = 0; n === 0 && waited < 30_000; waited += 1_000) {
    await page.waitForTimeout(1_000);
    n = await transitCount(page);
  }
  return assertTransitDrawn(n);
}

// The probe's reading (qa/924-end-signs/probe.mjs) beside the chips' own data.
const readChips = ({ stationId }) => {
  const map = window.sheetsMap;
  const style = map.getStyle();
  const ids = (re) => style.layers.filter((l) => re.test(l.id)).map((l) => l.id).filter((id) => map.getLayer(id));
  const letterLayers = ids(/^letter/);
  const all = map.queryRenderedFeatures({ layers: letterLayers });
  const round = (v) => Math.round(v * 10) / 10;
  const chip = (f) => {
    const p = f.properties;
    const q = f.geometry.type === 'Point' ? map.project(f.geometry.coordinates) : null;
    const px = p.held ? (p.px ?? [0, 0]) : [0, 0];
    return {
      layer: f.layer.id, route: p.route, held: p.held ?? false, px, em: p.em ?? null,
      point: q ? [round(q.x), round(q.y)] : null,
      probeScreen: q ? [round(q.x + px[0]), round(q.y + px[1])] : null,
      name: p.name ?? null, text: p.text ?? null, nid: p.nid ?? null, stationId: p.stationId ?? null,
    };
  };
  // Exactly the probe's grouping: a station name's id -> nid, then every letter with that nid.
  const nidOf = new Map(all.filter((f) => f.properties.shape === 'name' && f.properties.id !== undefined).map((f) => [f.properties.id, f.properties.nid]));
  const nid = nidOf.get(stationId);
  const byNid = all.filter((f) => f.properties.nid === nid).map(chip);
  const pairs = (list) => {
    let min = null;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      if (list[i].probeScreen && list[j].probeScreen) {
        const d = Math.hypot(list[i].probeScreen[0] - list[j].probeScreen[0], list[i].probeScreen[1] - list[j].probeScreen[1]);
        if (min === null || d < min) min = d;
      }
    }
    return min === null ? null : round(min);
  };
  const own = all.filter((f) => String(f.properties.stationId) === String(stationId)).map(chip);
  return { nid, byNid, minPairByNid: pairs(byNid), own, minPairOwn: pairs(own), letters: all.length };
};

const main = async () => {
  const stationsData = await fetch(`${BASE}/data/stations.geojson`).then((r) => r.json());
  const wanted = WANTED.map((w) => {
    const f = stationsData.features.find((x) => w.match.test(x.properties.name ?? ''));
    if (!f) throw new Error(`no station matching ${w.match} in ${BASE}/data/stations.geojson`);
    return { name: f.properties.name, id: f.properties.id, at: f.geometry.coordinates, zooms: w.zooms, dx: w.dx ?? 0 };
  });
  await mkdir(path.join(here, 'crops'), { recursive: true });
  const browser = await chromium.launch({ args: chromiumArgs() });
  // Readings already on disk are kept: a resumed run only adds its own captures.
  let prior = [];
  try { prior = JSON.parse(await readFile(path.join(here, 'chips.json'), 'utf8')).captures ?? []; } catch {}
  const results = { base: BASE, capturedAt: new Date().toISOString(), viewport: VIEWPORT, deviceScaleFactor: DPR, stations: wanted, captures: prior, failures: [] };
  try {
    for (const theme of ['light', 'dark']) {
      const ctx = await browser.newContext({
        viewport: VIEWPORT, deviceScaleFactor: DPR, isMobile: true, hasTouch: true,
        browserName: 'chromium', colorScheme: theme, serviceWorkers: 'allow',
      });
      const page = await ctx.newPage();
      let errors = [];
      page.on('pageerror', (e) => errors.push(String(e?.message ?? e)));
      await stubAnalytics(page);
      const open = async () => {
        await page.goto(`${BASE}/?theme=${theme}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
        await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000, polling: 100 });
        await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000, polling: 100 }).catch(() => {});
        await settled(page);
        await waitTransit(page);
      };
      await open();
      const views = [
        ...wanted.flatMap((st) => st.zooms.map((zoom) => ({ station: st, zoom, at: st.at, dx: st.dx }))),
        // The probe's own view, so its numbers can be checked against the picture.
        { station: null, zoom: 10, at: [PROBE_CENTRE[1], PROBE_CENTRE[0]], centre: true },
      ];
      for (const view of views) {
        const title = view.centre ? 'probe-centre' : view.station.name.replace(/\W+/g, '-').replace(/-+$/, '');
        const slug = `${title}-z${String(view.zoom).replace('.', '_')}-${theme}`;
        const file = `crops/${slug}.png`;
        // Resumable: a capture already on disk is kept (delete it to redo it).
        if (existsSync(path.join(here, file))) { console.log(`skip ${file} (exists)`); continue; }
        // A lost WebGL context makes the page reload itself; retry once after reopening.
        for (let attempt = 1; ; attempt++) try {
          await page.evaluate(({ at, zoom }) => window.sheetsMap.jumpTo({ center: at, zoom }), { at: view.at, zoom: view.zoom });
          await settled(page).catch(() => {});
          await page.waitForTimeout(1500);
          const p = await page.evaluate((at) => { const q = window.sheetsMap.project(at); return [q.x, q.y]; }, view.at);
          const clip = {
            x: Math.max(0, Math.min(VIEWPORT.width - CROP.width, p[0] - CROP.width / 2 + (view.dx ?? 0))),
            y: Math.max(0, Math.min(VIEWPORT.height - CROP.height, p[1] - CROP.height / 2)),
            ...CROP,
          };
          await page.screenshot({ path: path.join(here, file), clip });
          const chips = {};
          for (const st of view.centre ? wanted : [view.station]) chips[st.name] = await page.evaluate(readChips, { stationId: st.id });
          const drawn = await transitCount(page);
          const camera = await page.evaluate(() => {
            const m = window.sheetsMap; const c = m.getCenter();
            return { zoom: m.getZoom(), center: [c.lng, c.lat], theme: document.documentElement.dataset.theme };
          });
          results.captures = results.captures.filter((c) => c.file !== file);
          results.captures.push({ file, station: view.station?.name ?? null, zoom: view.zoom, theme, camera, transit: drawn, chips, errors });
          // Saved as each capture lands, so a stopped run keeps its readings.
          await writeFile(path.join(here, 'chips.json'), JSON.stringify(results, null, 2));
          console.log(`${file}: zoom=${camera.zoom} transit=${drawn} errors=${errors.length}`);
          for (const [name, c] of Object.entries(chips)) {
            console.log(`  ${name}: nid=${c.nid} minPairByNid=${c.minPairByNid} routesByNid=${c.byNid.map((x) => x.route ?? '?').join('')} own=${c.own.map((x) => x.route ?? '?').join('')} minPairOwn=${c.minPairOwn} letters=${c.letters}`);
            console.log(`    byNid=${JSON.stringify(c.byNid.slice(0, 24).map((x) => ({ r: x.route, held: x.held, px: x.px, em: x.em, at: x.probeScreen, layer: x.layer })))}`);
            console.log(`    own=${JSON.stringify(c.own.map((x) => ({ r: x.route, held: x.held, px: x.px, em: x.em, at: x.probeScreen, layer: x.layer })))}`);
          }
          errors = [];
          break;
        } catch (e) {
          const msg = String(e?.message ?? e);
          console.log(`FAILED try ${attempt} ${theme} z${view.zoom} ${view.station?.name ?? 'probe-centre'}: ${msg}`);
          await open().catch(() => {});
          if (attempt >= 2) {
            results.failures.push({ theme, zoom: view.zoom, station: view.station?.name ?? 'probe-centre', error: msg });
            break;
          }
        }
      }
      await ctx.close().catch(() => {});
    }
  } finally {
    await writeFile(path.join(here, 'chips.json'), JSON.stringify(results, null, 2));
    await browser.close();
  }
};

main().catch((e) => { console.error(e); process.exit(1); });
