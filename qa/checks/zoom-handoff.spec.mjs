import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { test, expect } from './quiet-fixture.mjs';
import { DRAWINGS, drawingAt } from '../../public/js/sheets/style.js';

const start = 8.75;
const end = 16;
const boundaries = DRAWINGS.map(({ zoom }) => zoom).filter((zoom) => zoom > start && zoom <= end);
const network = { offline: false, latency: 400, downloadThroughput: 9e6 / 8, uploadThroughput: 750e3 / 8 };
const commit = process.env.CHECK_BUILD_COMMIT ?? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

// Suppress gesture inertia so both runs stop at the same zoom. The scripted
// ease is essential so it still takes a full second under reduced motion.
test.use({ serviceWorkers: 'block' });

const places = {
  Alameda: { file: 'stations', name: 'Alameda Station' },
  Boulder: { file: 'facilities', name: 'Downtown Boulder Station' },
};

async function stationAt(page, { file, name }) {
  const response = await page.request.get(`/data/${file}.geojson`);
  expect(response.ok()).toBe(true);
  const { features } = await response.json();
  const station = features.find(({ properties }) => properties.name === name);
  expect(station, `${name} in the built data`).toBeDefined();
  return station;
}

for (const [place, location] of Object.entries(places)) {
  for (const gesture of ['pinch', 'ease']) {
    test(`${place} keeps drawing through a cold ${gesture} @deep`, async ({ page, context }, testInfo) => {
      const theme = testInfo.project.use.colorScheme;
      const dir = new URL(`../.scratch/zoom-handoff/${process.env.CHECK_RUN ?? commit}/${place.toLowerCase()}-${theme}-${gesture}/`, import.meta.url);
      await mkdir(dir, { recursive: true });
      const station = await stationAt(page, location);
      const [lon, lat] = station.geometry.coordinates;
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      await cdp.send('Network.emulateNetworkConditions', network);
      await page.addInitScript(() => {
        const fetch = window.fetch;
        window.drawingRequests = [];
        window.fetch = (input, options) => {
          const path = new URL(input instanceof Request ? input.url : input, location.href).pathname;
          if (/^\/tiles\/(sheet|routes)-/.test(path)) {
            window.drawingRequests.push({ path, zoom: window.sheetsMap?.getZoom(), ms: performance.now() });
          }
          return fetch(input, options);
        };
      });
      await page.goto(`/?theme=${theme}#${start}/${lat}/${lon}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.sheetsReady);
      const result = await page.evaluate(async ({ gesture, boundaries, start, end }) => {
        const map = window.sheetsMap;
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) throw new Error('Pinch inertia is still enabled');
        // The style can still grow: the other drawings install in slices after
        // sheetsReady (#970), so a one-time snapshot would query only the opening
        // drawing's layers at deep zooms and report no drawing while the map draws
        // the fallback cover. Keep the lists current; every assertion is unchanged.
        let layers, rail, bus, ground, streets, labels;
        const readLayers = () => {
          layers = map.getStyle().layers;
          rail = layers.filter(({ id, type }) => type === 'line' && id.startsWith('rail-')).map(({ id }) => id);
          bus = layers.filter(({ id, type }) => type === 'line' && id.startsWith('bus-')).map(({ id }) => id);
          ground = layers.filter(({ id, source }) => source === 'ground' && !/-[\d.]+$/.test(id)).map(({ id }) => id);
          streets = layers.filter(({ id, type }) => type === 'line' && id.startsWith('roads-')).map(({ id }) => id);
          labels = layers.filter(({ id, type, layout }) => type === 'symbol' &&
            layout?.['text-field'] && !id.startsWith('keep-')).map(({ id }) => id);
        };
        readLayers();
        const frames = [];
        const captures = {};
        const canvas = map.getCanvas();
        let leg = 'in';
        let previous = start;
        const started = performance.now();
        const capture = (key) => {
          if (captures[key]) return;
          // Copy while the render callback still owns the WebGL drawing buffer.
          const copy = document.createElement('canvas');
          copy.width = canvas.clientWidth;
          copy.height = canvas.clientHeight;
          copy.getContext('2d').drawImage(canvas, 0, 0, copy.width, copy.height);
          captures[key] = { frame: frames.length - 1, png: copy.toDataURL('image/png').split(',')[1] };
        };
        const sample = () => {
          if (map.getStyle().layers.length !== layers.length) readLayers();
          const zoom = map.getZoom();
          const count = (layers) => map.queryRenderedFeatures({ layers }).length;
          const ink = map.queryRenderedFeatures({ layers: [...rail, ...bus] });
          const frame = {
            ms: Math.round(performance.now() - started), leg, zoom, ground: count(ground),
            rail: ink.filter(({ layer }) => layer.id.startsWith('rail-')).length,
            bus: ink.filter(({ layer }) => layer.id.startsWith('bus-')).length,
            streets: count(streets),
            labels: count(labels),
            drawings: [...new Set(ink.map(({ source }) => source))].sort(),
            visible: [...new Set(rail.map((id) => map.getLayer(id)).filter((layer) => !layer.isHidden(zoom)).map(({ source }) => source))],
            crossed: boundaries.filter((at) => Math.min(previous, zoom) < at && at <= Math.max(previous, zoom)),
          };
          frames.push(frame);
          previous = zoom;
          const band = boundaries.findLast((at) => at <= zoom) ?? start;
          const kind = ink.length ? (frame.labels ? 'drawn' : 'no-labels') :
            frame.streets || frame.labels ? 'transit-gap' : 'drawing-gap';
          capture(`${leg}-${band}-${kind}`);
        };
        const frame = () => new Promise(requestAnimationFrame);
        const idle = () => new Promise((resolve) => {
          map.once('idle', () => { capture(`${leg}-settled`); resolve(); });
          map.triggerRepaint();
        });
        const held = () => Object.fromEntries(Object.entries(map.style.tileManagers).map(([id, manager]) =>
          [id, { inView: manager.getIds().length, cache: manager._outOfViewCache.order.length }]));
        const move = async (to) => {
          if (gesture === 'ease') {
            map.easeTo({ zoom: to, duration: 1000, essential: true, easing: (t) => t });
            return;
          }
          const target = map.getCanvasContainer();
          const box = canvas.getBoundingClientRect();
          const x = box.left + box.width / 2;
          const y = box.top + box.height / 2;
          const spread = (type, distance) => {
            const touches = distance === 0 ? [] : [-1, 1].map((sign, identifier) =>
              new Touch({ identifier, target, clientX: x + sign * distance / 2, clientY: y }));
            target.dispatchEvent(new TouchEvent(type, { touches, targetTouches: touches, bubbles: true, cancelable: true }));
          };
          const from = map.getZoom();
          // A tiny margin clears zoom 16 after Touch coordinates round to floats.
          const delta = to - from + (to === end ? 0.00001 : 0);
          const distance = to > from ? 2 : 2 * 2 ** (from - to);
          spread('touchstart', distance);
          for (let step = 1; step <= 18; step++) {
            spread('touchmove', distance * 2 ** (delta * step / 18));
            await frame();
          }
          await frame();
          spread('touchend', 0);
        };
        map.on('render', sample);
        map.triggerRepaint();
        await frame();
        const opening = held();
        await move(end);
        await idle();
        const zoomedIn = held();
        const peakZoom = map.getZoom();
        leg = 'out';
        await move(start);
        await idle();
        const zoomedOut = held();
        const finalZoom = map.getZoom();
        map.off('render', sample);
        return { frames, captures, requests: window.drawingRequests, opening, zoomedIn, zoomedOut, peakZoom, finalZoom };
      }, { gesture, boundaries, start, end });

      const { captures, frames, requests, ...measurements } = result;
      const gaps = frames.filter(({ ground, rail, bus }) => ground > 0 && rail + bus === 0);
      const missingDrawing = frames.filter(({ rail, bus, streets, labels }) => rail + bus + streets + labels === 0);
      const blank = frames.filter(({ rail, bus }) => rail + bus === 0);
      const doubled = frames.filter(({ drawings, visible }) => drawings.length > 1 || visible.length > 1);
      const early = DRAWINGS.slice(1).map(({ id, zoom }) => ({
        boundary: zoom, source: `sheet-${id}`,
        first: requests.find(({ path }) => path.startsWith(`/tiles/sheet-${id}/`))?.zoom,
      }));
      const pictures = {};
      for (const [name, { frame, png }] of Object.entries(captures)) {
        pictures[`${name}.png`] = frame;
        await writeFile(new URL(`${name}.png`, dir), Buffer.from(png, 'base64'));
      }
      await writeFile(new URL('frames.json', dir), JSON.stringify({
        commit, theme, gesture, station: { name: station.properties.name, center: [lon, lat] }, boundaries, network,
        ...measurements, early, frames, requests, pictures,
      }, null, 2));
      for (const leg of ['in', 'out']) {
        expect([...new Set(frames.filter((frame) => frame.leg === leg).flatMap(({ crossed }) => crossed))].sort((a, b) => a - b))
          .toEqual(boundaries);
      }
      expect(result.peakZoom).toBeCloseTo(end, 4);
      expect(result.finalZoom).toBeCloseTo(start, 4);
      expect(frames.some(({ ground, rail }) => ground > 0 && rail > 0)).toBe(true);
      expect(missingDrawing.map(({ leg, zoom, crossed }) => ({ leg, zoom, crossed })), 'frames without the map drawing').toEqual([]);
      expect(gaps.map(({ leg, zoom, crossed }) => ({ leg, zoom, crossed })), 'ground-only frames').toEqual([]);
      expect(doubled, 'frames drawing lines from two transit drawings').toEqual([]);
      expect(blank.map(({ leg, zoom }) => ({ leg, zoom })), 'frames without transit').toEqual([]);
      // The district and first detail drawings omit local text in a close
      // Boulder view. Separate that fallback case from labels dropping out
      // after the nominal drawing is already active.
      const unlabelled = frames.filter(({ labels, zoom, drawings }) =>
        !labels && (place === 'Alameda' || drawings.includes(`sheet-${drawingAt(zoom).id}`)));
      expect(unlabelled.map(({ leg, zoom }) => ({ leg, zoom })), 'frames without expected labels').toEqual([]);
      expect(frames.some(({ streets }) => streets > 0), 'visible street features').toBe(true);
      expect(frames[pictures['in-settled.png']].drawings, 'zoom 16 switches to its finished drawing').toEqual([`sheet-${DRAWINGS.at(-1).id}`]);
      expect(frames[pictures['out-settled.png']].drawings, 'zooming back out restores the district drawing').toEqual([`sheet-${DRAWINGS[0].id}`]);
    });
  }
}

test('warm requests the next sheet and picked route below their boundary @deep', async ({ page }) => {
  const station = await stationAt(page, places.Alameda);
  const [lon, lat] = station.geometry.coordinates;
  const route = station.properties.buses.split(' ')[0];
  const tileRequests = new Set();
  page.on('request', (request) => {
    // Tiles come loose (/tiles/sheet-1/12/1/2.pbf) or packed in an archive
    // (/tiles/sheet-1-overview-<hash>.pmtiles, the published form): name the
    // source either way.
    const name = new URL(request.url()).pathname.match(/^\/tiles\/([^/]+)/)?.[1];
    const source = name?.replace(/\.pmtiles$/, '').replace(/-(overview|mid|street)-[0-9a-f]+$/, '');
    if (source) tileRequests.add(source);
  });
  await page.goto(`/#${start}/${lat}/${lon}/bus/${encodeURIComponent(route)}`);
  await page.waitForFunction(() => window.sheetsReady);
  for (const next of DRAWINGS.slice(1, 3)) {
    await page.evaluate((zoom) => {
      window.sheetsMap.easeTo({ zoom, duration: 1000, essential: true });
    }, next.zoom - 0.25);
    for (const source of [`sheet-${next.id}`, `routes-${next.id}`]) {
      await expect.poll(() => tileRequests.has(source), { message: `${source} requested before zoom ${next.zoom}` }).toBe(true);
    }
    expect(await page.evaluate(() => window.sheetsMap.getZoom())).toBeLessThan(next.zoom);
  }
});
