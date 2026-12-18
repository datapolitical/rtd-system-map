// Probe the line-end signs at every rail end (#924): where each letter chip is
// drawn, and pixel captures of the ends and the whole district.
// Run: node qa/924-end-signs/probe.mjs --tag before|after [--base http://localhost:8788]
// Writes shots/<tag>-* summaries and <tag>-summary.json.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const BASE = opt('--base') ?? 'http://localhost:8788';
const TAG = opt('--tag') ?? 'run';
const OUT = new URL('./', import.meta.url);
const ZOOMS = [9, 10];
const CENTRE = [39.74, -104.99];

const read = async (name) => JSON.parse(await readFile(new URL(`../../public/data/${name}.geojson`, import.meta.url), 'utf8'));
const place = (p) => p.map((v) => Math.round(v * 1e5)).join(',');
// Each end sign's station id, so its chips are read by nid, not by being near it.
const stationId = new Map((await read('stations')).features.map((f) => [place(f.geometry.coordinates), f.properties.id]));
const labels = await read('labels');
const ends = labels.features
  .filter((f) => f.properties?.kind === 'end' && f.properties.anchor)
  .map((f) => ({ name: f.properties.name, at: f.geometry.coordinates, anchor: f.properties.anchor, id: stationId.get(place(f.geometry.coordinates)) }));

const phone = { ...devices['iPhone 14'], browserName: 'chromium' };
delete phone.defaultBrowserType;

await mkdir(new URL('./shots/', OUT), { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const summary = {};
let failed = false;
for (const theme of ['light', 'dark']) {
  for (const zoom of ZOOMS) {
    const context = await browser.newContext({ ...phone, colorScheme: theme });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}/#${zoom}/${CENTRE[0]}/${CENTRE[1]}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 120_000 }).catch(() => {});
    await page.evaluate(({ zoom, centre }) => {
      const m = window.sheetsMap;
      if (Math.abs(m.getZoom() - zoom) > 0.01) m.jumpTo({ center: [centre[1], centre[0]], zoom });
    }, { zoom, centre: CENTRE });
    await page.waitForTimeout(3000);
    const found = await page.evaluate(({ ends }) => {
      const map = window.sheetsMap;
      const style = map.getStyle();
      const ids = (re) => style.layers.filter((l) => re.test(l.id)).map((l) => l.id).filter((id) => map.getLayer(id));
      const transitLayers = ids(/^(rail|route-line|station)(-|$)/);
      const letterLayers = ids(/^letter/);
      const transit = map.queryRenderedFeatures({ layers: transitLayers });
      const all = map.queryRenderedFeatures({ layers: letterLayers });
      // A station's chips carry the nid of its name (drawSheet sets it on both).
      const nidOf = new Map(all.filter((f) => f.properties.shape === 'name' && f.properties.id !== undefined).map((f) => [f.properties.id, f.properties.nid]));
      const out = {};
      for (const e of ends) {
        const s = map.project(e.at);
        const nid = nidOf.get(e.id);
        const near = nid === undefined ? [] : all.filter((f) => f.properties.nid === nid);
        const chips = near.map((f) => {
          const q = f.geometry.type === 'Point' ? map.project(f.geometry.coordinates) : s;
          const px = f.properties.held ? (f.properties.px ?? [0, 0]) : [0, 0];
          return { route: f.properties.route, held: f.properties.held ?? false, screen: [Math.round((q.x + px[0]) * 10) / 10, Math.round((q.y + px[1]) * 10) / 10] };
        });
        let minPair = Infinity;
        for (let i = 0; i < chips.length; i++) for (let j = i + 1; j < chips.length; j++) {
          minPair = Math.min(minPair, Math.hypot(chips[i].screen[0] - chips[j].screen[0], chips[i].screen[1] - chips[j].screen[1]));
        }
        const minStation = chips.length ? Math.min(...chips.map((c) => Math.hypot(c.screen[0] - s.x, c.screen[1] - s.y))) : null;
        out[e.name] = {
          station: [Math.round(s.x * 10) / 10, Math.round(s.y * 10) / 10], anchor: e.anchor,
          routes: chips.map((c) => c.route).join(''),
          chips: chips.map((c) => c.screen),
          minPair: chips.length > 1 ? Math.round(minPair * 10) / 10 : null,
          minStation: minStation === null ? null : Math.round(minStation * 10) / 10,
        };
      }
      return { transit: transit.length, letters: all.length, out };
    }, { ends });
    // Every capture must show transit drawn; a blank one is kept as evidence but fails the run.
    if (!found.transit) { console.error(`NO TRANSIT at z${zoom} ${theme}: the capture would be blank`); failed = true; }
    await page.screenshot({ path: new URL(`shots/${TAG}-regional-z${zoom}-${theme}.png`, OUT).pathname });
    // Close crops of the two ends the issue names, both themes and zooms.
    for (const e of ends.filter((x) => /RidgeGate|Lincoln/.test(x.name))) {
      const s = await page.evaluate((at) => { const p = window.sheetsMap.project(at); return [p.x, p.y]; }, e.at);
      const [vw, vh] = [page.viewportSize().width, page.viewportSize().height];
      const clip = {
        x: Math.max(0, Math.min(vw - 240, s[0] - 120)), y: Math.max(0, Math.min(vh - 190, s[1] - 95)),
        width: 240, height: 190,
      };
      await page.screenshot({ path: new URL(`shots/${TAG}-${e.name.replace(/\W+/g, '-')}-z${zoom}-${theme}.png`, OUT).pathname, clip });
    }
    summary[`z${zoom}-${theme}`] = { transit: found.transit, letters: found.letters, errors, ends: found.out };
    console.log(`z${zoom} ${theme}: transit=${found.transit} letters=${found.letters} errors=${errors.length}`);
    for (const [name, v] of Object.entries(found.out)) {
      console.log(`  ${name.padEnd(18)} ${v.routes.padEnd(4)} anchor=${String(v.anchor).padEnd(12)} minPair=${String(v.minPair).padEnd(6)} minStation=${String(v.minStation).padEnd(6)} chips=${JSON.stringify(v.chips)}`);
    }
    await context.close();
  }
}
await browser.close();
await writeFile(new URL(`./${TAG}-summary.json`, OUT), JSON.stringify(summary, null, 2) + '\n');
console.log(`wrote ${TAG}-summary.json`);
if (failed) process.exitCode = 1;
