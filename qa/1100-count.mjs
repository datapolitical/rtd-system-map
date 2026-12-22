// #1100: route numbers at z14-z16 in the densest bus areas, light and dark, on a
// phone. Reuses the #952 count method (per-route number counts from the rendered
// line and label features) and adds the two things #1100 asks for: the minimum
// screen distance between two different numbers, and overlaps with station names.
// The five places are chosen at run time from the busiest bus stops by distinct
// route count in public/data/route-stops.geojson, never a fixed list.
//   node qa/1100-count.mjs before
//   node qa/1100-count.mjs after
import http from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { launch, openPage } from './screen/capture.mjs';
import { labelLayers, readFeatures } from './screen/inpage.mjs';
import { bands, bandAt } from './screen/grid.mjs';
import { countTransitFeatures } from './lib/transit-guard.mjs';

const args = process.argv.slice(2);
const label = args.find((a) => !a.startsWith('--'));
if (!['before', 'after'].includes(label)) { console.error('usage: node qa/1100-count.mjs before|after [--url URL]'); process.exit(64); }
// With --url the page is already served (the live site or a preview): read its data too.
const given = args.includes('--url') ? args[args.indexOf('--url') + 1] : null;

// --- the densest bus places, from the data, not a list -------------------------
const stopsFile = JSON.parse(given
  ? await (await fetch(`${given.replace(/\/$/, '')}/data/route-stops.geojson`)).text()
  : await readFile(path.resolve('public/data/route-stops.geojson'), 'utf8'));
const stops = (stopsFile.features ?? stopsFile).flatMap((f) => {
  const p = f.properties ?? {};
  if (p.mode && p.mode !== 'bus') return [];
  const [lon, lat] = f.geometry?.coordinates ?? [];
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return [];
  const routes = new Set(String(p.routes ?? p.lines ?? '').split(/[ ,]+/).filter(Boolean));
  return routes.size ? [{ lon, lat, routes: routes.size, name: p.name ?? '' }] : [];
}).sort((a, b) => b.routes - a.routes || a.name.localeCompare(b.name));
const metres = (a, b) => {
  const dx = (a.lon - b.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180);
  const dy = (a.lat - b.lat) * 110540;
  return Math.hypot(dx, dy);
};
const PLACES = [];
for (const s of stops) {
  if (PLACES.length >= 5) break;
  if (PLACES.every((p) => metres(p, s) >= 900)) PLACES.push(s);
}
if (PLACES.length < 5) throw new Error(`only ${PLACES.length} dense places found`);

// --- geometry helpers (boxes are [x, y, w, h, angle] in screen css px) ----------
const corners = ({ x, y, w, h, angle }) => {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    .map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]);
};
const axis = (pts, [ax, ay]) => pts.map(([x, y]) => x * ax + y * ay);
function overlap(a, b) {
  const [ca, cb] = [corners(a), corners(b)];
  for (const pts of [ca, cb]) {
    for (let i = 0; i < 4; i++) {
      const [p, q] = [pts[i], pts[(i + 1) % 4]];
      const ax = [-(q[1] - p[1]), q[0] - p[0]];
      const [a0, a1] = [Math.min(...axis(ca, ax)), Math.max(...axis(ca, ax))];
      const [b0, b1] = [Math.min(...axis(cb, ax)), Math.max(...axis(cb, ax))];
      if (a1 <= b0 + 1e-9 || b1 <= a0 + 1e-9) return false;
    }
  }
  return true;
}
const aabb = (b) => {
  const cs = corners(b);
  const xs = cs.map((p) => p[0]), ys = cs.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
};
const boxGap = (a, b) => {
  const [A, B] = [aabb(a), aabb(b)];
  const dx = Math.max(B[0] - (A[0] + A[2]), 0, A[0] - (B[0] + B[2]));
  const dy = Math.max(B[1] - (A[1] + A[3]), 0, A[1] - (B[1] + B[3]));
  return Math.hypot(dx, dy);
};

let server = null;
let url = given;
const root = path.resolve('public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
if (!url) {
server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root)) throw new Error('outside');
    const body = await readFile(f);
    const type = TYPES[path.extname(f)] ?? 'application/octet-stream';
    const range = req.headers.range && /bytes=(\d+)-(\d*)/.exec(req.headers.range);
    const headers = { 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range,content-length,etag' };
    if (range) {
      const start = +range[1];
      const end = range[2] ? Math.min(+range[2], body.length - 1) : body.length - 1;
      const part = body.subarray(start, end + 1);
      res.writeHead(206, { ...headers, 'content-type': type, 'content-length': part.length, 'content-range': `bytes ${start}-${end}/${body.length}` });
      res.end(req.method === 'HEAD' ? undefined : part);
    } else {
      res.writeHead(200, { ...headers, 'content-type': type, 'content-length': body.length });
      res.end(req.method === 'HEAD' ? undefined : body);
    }
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
url = `http://127.0.0.1:${server.address().port}`;
}

// Text sizes as the style actually sets them, so a box is the page's own size.
function layerSizes() {
  const out = {};
  for (const l of window.sheetsMap.getStyle().layers) {
    if (l.type !== 'symbol') continue;
    const size = window.sheetsMap.getLayoutProperty(l.id, 'text-size');
    out[l.id] = typeof size === 'number' ? size : null;
  }
  return out;
}

// Drawn bus routes and their screen pixels, straight from the rendered line
// features' kind (a bus line's `cls` is its colour class, not its kind).
function drawnRoutePixels() {
  const map = window.sheetsMap;
  const project = (c) => map.project(c);
  const pts = (g) => {
    const lines = g.type === 'Point' ? [[g.coordinates]] : g.type === 'MultiPoint' ? [g.coordinates] : g.type === 'LineString' ? [g.coordinates]
      : g.type === 'MultiLineString' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? [g.coordinates[0][0]] : [];
    return lines.map((line) => line.map((c) => { const p = project(c); return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]; }));
  };
  const routes = {};
  for (const l of map.getStyle().layers) {
    if (l.type !== 'line' || !String(l.source).startsWith('sheet-') || map.getLayer(l.id).minzoom >= 24) continue;
    for (const f of map.queryRenderedFeatures({ layers: [l.id] })) {
      const p = f.properties || {};
      if (!['bus', 'bus-pair', 'route-line'].includes(p.kind)) continue;
      const px = pts(f.geometry).flat();
      for (const r of String(p.routes ?? p.route ?? '').split(/[ ,]+/).filter(Boolean)) (routes[r] ??= []).push(...px);
    }
  }
  return routes;
}

const out = `qa/1100-dense-numbers/${label}`;
await mkdir(out, { recursive: true });
const browser = await launch('chromium', { software: true });
const summary = {};
try {
  for (const theme of ['light', 'dark']) {
    const session = await openPage(browser, { url, theme, viewport: 'phone' });
    await session.page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120_000 });
    // Throwaway moves over the first two views before measuring: drawings and their label
    // layers install on demand, and the first visit to a drawing after ready can draw its
    // lines before its labels are there (which would count every route on that view as
    // unnamed). Visiting z15 and then z14 leaves the first two views warm.
    for (const zoom of [15, 14]) {
      await session.page.evaluate(({ lat, lon, zoom }) => { location.hash = `#${zoom}/${lat}/${lon}`; }, { ...PLACES[0], zoom });
      await session.page.waitForTimeout(4000);
    }
    const bs = bands(session.zooms, session.zooms.max);
    const sizes = await session.page.evaluate(layerSizes);
    const views = {};
    for (const place of PLACES) {
      for (const zoom of [14, 15, 16]) {
        const id = `${place.name.replace(/[^A-Za-z0-9]+/g, '-').slice(0, 28)}-z${zoom}`;
        const band = bandAt(bs, zoom);
        // A measurement sweep: the harness goTo, capped at 60 s a view, and with the settle
        // frames goTo ends on, so labels are placed before they are read. A view that never
        // arrives fails below instead of counting the opening drawing as if it were this one.
        const at = await session.page.evaluate(async ({ lat, lon, zoom, expectId }) => {
          const map = window.sheetsMap;
          const frames = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
          const target = `#${zoom}/${lat}/${lon}`;
          location.hash = target;
          const t0 = performance.now();
          let asked = t0;
          for (;;) {
            await frames();
            const c = map.getCenter();
            const there = Math.abs(map.getZoom() - zoom) < 0.01 && Math.abs(c.lat - lat) < 1e-4 && Math.abs(c.lng - lon) < 1e-4;
            if (there && !map.isMoving() && map.isStyleLoaded() && map.areTilesLoaded() && map.loaded()) break;
            const now = performance.now();
            if (now - t0 > 60000) break;
            // The page's hashchange listener is attached after sheetsReady: a hash set in that
            // first moment is lost. Ask again every two seconds until the view arrives.
            if (now - asked > 2000) {
              asked = now;
              window.dispatchEvent(new HashChangeEvent('hashchange', { newURL: `${location.origin}${location.pathname}${target}` }));
            }
            await new Promise((ok) => setTimeout(ok, 50));
          }
          await new Promise((ok) => { const t = setTimeout(ok, 4000); map.once('idle', () => { clearTimeout(t); ok(); }); map.triggerRepaint(); });
          await frames();
          const c = map.getCenter();
          const layer = expectId != null && map.getLayer(`name-${expectId}`);
          const arrived = Math.abs(map.getZoom() - zoom) < 0.01 && Math.abs(c.lat - lat) < 1e-4 && Math.abs(c.lng - lon) < 1e-4;
          return { zoom: map.getZoom(), lat: c.lat, lon: c.lng, arrived, drawn: expectId == null || Boolean(layer && layer.minzoom < 24) };
        }, { lat: place.lat, lon: place.lon, zoom, expectId: band?.id ?? null });
        // The camera must be at the view being measured: the opening drawing would count every
        // route of the network as if none were labelled at this place.
        if (!at.arrived) throw new Error(`${id} ${theme}: the camera did not reach z${zoom} at ${place.name} (at ${at.zoom} ${at.lat.toFixed(5)},${at.lon.toFixed(5)})`);
        let n = await session.page.evaluate(countTransitFeatures);
        for (let tries = 0; n < 1 && tries < 10; tries++) {
          await session.page.evaluate(() => { window.sheetsMap.triggerRepaint(); });
          await session.page.waitForTimeout(1000);
          n = await session.page.evaluate(countTransitFeatures);
        }
        if (n < 1) throw new Error(`${id} ${theme}: no transit drew at ${JSON.stringify(at)}`);
        // The label layers active at this drawing: read after the move, since a layer
        // outside the active drawing is held at minzoom 24.
        const layers = await session.page.evaluate(labelLayers);
        await session.page.evaluate((l) => { window.__scrLabels = l; }, layers);
        const classOf = Object.fromEntries(layers.map((l) => [l.id, l.id.replace(/-\d+(\.\d+)?$/, '')]));
        const found = await session.page.evaluate(readFeatures, { classOf });
        const routePts = await session.page.evaluate(drawnRoutePixels);
        const drawn = Object.keys(routePts).sort();
        const extent = Object.fromEntries(Object.entries(routePts).map(([r, pts]) => {
          const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
          return [r, Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))];
        }));
        // Number labels: text, routes, and an estimated screen box.
        const numbers = [];
        for (const l of found.labels) {
          if (!['bus-number', 'bus-stack'].includes(l.cls)) continue;
          const text = String(l.text ?? '');
          const tokens = text.split(/[,\n\s]+/).filter(Boolean);
          if (!tokens.length) continue;
          const size = sizes[l.layer] ?? 10;
          const rows = text.split('\n');
          const w = Math.max(...rows.map((r) => r.length)) * size * 0.5 + 8;
          const h = rows.length * size * 1.15;
          let x = l.anchor[0], y = l.anchor[1], angle = 0;
          if (l.cls === 'bus-stack') angle = ((l.props?.angle ?? 0) * Math.PI) / 180;
          else if (l.pts?.length > 1) {
            const [a, b] = [l.pts[0], l.pts.at(-1)];
            angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
            x = (a[0] + b[0]) / 2; y = (a[1] + b[1]) / 2;
          }
          numbers.push({ layer: l.layer, text, tokens, box: { x, y, w, h, angle } });
        }
        const counts = Object.fromEntries(drawn.map((r) => [r, 0]));
        const extra = {};
        for (const nm of numbers) for (const t of nm.tokens) {
          if (t in counts) counts[t]++;
          else extra[t] = (extra[t] ?? 0) + 1;
        }
        const zero = drawn.filter((r) => counts[r] === 0);
        const spanningZero = zero.filter((r) => extent[r] >= 0.6 * 390 || extent[r] >= 0.6 * 844);
        // Minimum gap between two labels that carry different numbers.
        let minGap = null;
        for (let i = 0; i < numbers.length; i++) {
          for (let j = i + 1; j < numbers.length; j++) {
            const [a, b] = [numbers[i], numbers[j]];
            const same = a.tokens.join(',') === b.tokens.join(',');
            if (same) continue;
            const d = overlap(a.box, b.box) ? 0 : boxGap(a.box, b.box);
            if (!minGap || d < minGap.d) minGap = { a: a.text, b: b.text, d: Math.round(d * 10) / 10 };
          }
        }
        // Numbers whose ink lands on a station name's box.
        const names = found.labels.filter((l) => l.cls === 'name' && l.props?.bx);
        const nameOverlaps = [];
        for (const nm of numbers) {
          for (const na of names) {
            const [x0, y0, x1, y1] = String(na.props.bx).split(',').map(Number);
            const box = { x: na.anchor[0] + (x0 + x1) / 2, y: na.anchor[1] + (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, angle: 0 };
            if (overlap(nm.box, box)) nameOverlaps.push({ number: nm.text, name: na.text });
          }
        }
        views[id] = { place: place.name, stopRoutes: place.routes, theme, zoom, at, transit: n,
          drawn: drawn.length, counts, extra, zero, spanningZero: spanningZero.map((r) => ({ route: r, extent: Math.round(extent[r]) })),
          minGap, nameOverlaps,
          debug: { labelLayers: layers.filter((l) => /number|stack/.test(l.id)).map((l) => l.id).slice(0, 8), labels: found.labels.length,
            numberLabels: found.labels.filter((l) => /number|stack/.test(l.cls)).length,
            sample: found.labels.filter((l) => /number|stack/.test(l.cls)).slice(0, 3).map((l) => ({ layer: l.layer, cls: l.cls, text: l.text })) } };
        await session.page.screenshot({ path: `${out}/${id}-${theme}.png` });
        console.log(`${id} ${theme}: ${n} transit, ${drawn.length} routes, ${numbers.length} lists, zero ${zero.length}, spanning-zero ${spanningZero.length}, minGap ${minGap?.d ?? '-'}px, name overlaps ${nameOverlaps.length}`);
      }
    }
    summary[theme] = views;
    await session.context.close();
  }
  await writeFile(`${out}/counts.json`, JSON.stringify({ places: PLACES, summary }, null, 1));
  console.log('places:', PLACES.map((p) => `${p.name} (${p.routes})`).join(' | '));
} finally {
  await browser.close();
  server?.close();
}
