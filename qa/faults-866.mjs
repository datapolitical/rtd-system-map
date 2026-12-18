// Bus shape faults, issue #866 (fresh list on current main): for each open
// shape-off or shape-direction group, read the drawn bus line at the finding's
// exact view against the basemap streets under it, RTD's own route lines and
// RTD's GTFS shapes. Fresh page per view, camera asserted, transit features
// rendered, one screenshot per view in dark and light.
// Groups: qa/faults-866-places.json.
//
//   node qa/faults-866.mjs
//
// Writes qa/faults-866/<group>-<theme>.png and qa/faults-866/probe.json.
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { loadShapes } from './screen/lib/shape-feed.mjs';

const SITE = process.env.FAULTS_SITE ?? 'https://rtd-system-map.pages.dev';
const PLACES = JSON.parse(await readFile(new URL('./faults-866-places.json', import.meta.url), 'utf8'));
const THEMES = ['dark', 'light'];
const OUTDIR = 'qa/faults-866';
const DEG = Math.PI / 180;
await mkdir(OUTDIR, { recursive: true });

// RTD's feed shapes (shapes.txt), kept near the places so the page payload stays small.
const { shapes, source: shapesSource } = await loadShapes({});
const gtfs = {};
if (shapes) {
  for (const [route, lines] of shapes) {
    const keep = lines.filter((l) => l.some(([lon, lat]) => PLACES.some((p) => Math.abs(lat - p.lat) < 0.08 && Math.abs(lon - p.lon) < 0.08)));
    if (keep.length) gtfs[route] = keep;
  }
}
console.log('GTFS shapes:', shapesSource, 'routes near the places:', Object.keys(gtfs).length);

const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist'] });
const out = [];
try {
  for (const p of PLACES) {
    for (const theme of THEMES) {
      const id = `${p.group}-${theme}`;
      const url = `${SITE}/?theme=${theme}#${p.zoom.toFixed(1)}/${p.lat.toFixed(5)}/${p.lon.toFixed(5)}`;
      let ctx = null;
      try {
        ctx = await browser.newContext({
          viewport: { width: 402, height: 874 }, deviceScaleFactor: 2,
          colorScheme: theme, serviceWorkers: 'block',
        });
        const page = await ctx.newPage();
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
        await page.waitForFunction(() => {
          const m = window.sheetsMap;
          return m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
        }, null, { timeout: 120000 });
        await page.waitForTimeout(2500);

        const info = await page.evaluate(async ({ p, gtfs: gtfsArg }) => {
          const DEG = Math.PI / 180;
          const m = window.sheetsMap;
          const c = m.getCenter();
          const centrePx = m.project([c.lng, c.lat]);
          const layers = m.getStyle().layers.map((l) => l.id);
          const transitLayers = layers.filter((x) => /^bus(-|$)|^pair-|^rail(-|$)/.test(x));
          const featLines = [];
          let transitFeats = 0;
          const busRoutes = new Set();
          for (const lid of transitLayers) {
            let fs = [];
            try { fs = m.queryRenderedFeatures({ layers: [lid] }); } catch { continue; }
            transitFeats += fs.length;
            for (const f of fs) {
              const pr = f.properties ?? {};
              for (const r of String(pr.routes ?? '').split(/[ ,]+/).filter(Boolean)) busRoutes.add(r);
              if (pr.kind !== 'bus') continue;
              const g = f.geometry;
              const lines = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
              for (const l of lines) featLines.push({ layer: lid, routes: String(pr.routes ?? ''), coords: l });
            }
          }
          // Basemap roads and their names, from the loaded ground tiles.
          const roadFeats = m.querySourceFeatures('ground', { sourceLayer: 'transportation' });
          const nameFeats = m.querySourceFeatures('ground', { sourceLayer: 'transportation_name' });
          const roads = [];
          for (const f of roadFeats) {
            const g = f.geometry;
            const lines = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
            for (const l of lines) roads.push({ cls: f.properties?.class ?? '', coords: l });
          }
          const names = [];
          for (const f of nameFeats) {
            const g = f.geometry;
            const lines = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
            const nm = f.properties?.name ?? f.properties?.ref ?? '';
            for (const l of lines) names.push({ name: String(nm), cls: f.properties?.class ?? '', coords: l });
          }
          // One segment list per feature, in screen px.
          const segsOf = (items) => {
            const out = [];
            for (const it of items) {
              const pts = it.coords.map((xy) => m.project(xy));
              for (let i = 1; i < pts.length; i++) {
                const a = pts[i - 1], b = pts[i];
                out.push({ ...it, ax: a.x, ay: a.y, bx: b.x, by: b.y });
              }
            }
            return out;
          };
          const roadSegs = segsOf(roads);
          const nameSegs = segsOf(names.filter((n) => n.name));
          // RTD's own route lines (the shape checks' truth), from the site's data.
          const guideJson = await (await fetch('/data/routes.geojson')).json();
          const guideByRoute = new Map();
          for (const f of guideJson.features ?? []) {
            const route = String(f.properties?.route ?? '');
            const g = f.geometry;
            const lines = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
            if (!guideByRoute.has(route)) guideByRoute.set(route, []);
            const segs = guideByRoute.get(route);
            for (const l of lines) {
              const pts = l.map((xy) => m.project(xy));
              for (let i = 1; i < pts.length; i++) segs.push({ route, ax: pts[i - 1].x, ay: pts[i - 1].y, bx: pts[i].x, by: pts[i].y });
            }
          }
          // RTD's GTFS shapes, projected (passed in from the feed).
          const gtfsByRoute = new Map();
          for (const [route, lines] of Object.entries(gtfsArg)) {
            const segs = [];
            for (const l of lines) {
              const pts = l.map((xy) => m.project(xy));
              for (let i = 1; i < pts.length; i++) segs.push({ route, ax: pts[i - 1].x, ay: pts[i - 1].y, bx: pts[i].x, by: pts[i].y });
            }
            gtfsByRoute.set(route, segs);
          }
          const nearSeg = (segs, x, y, maxD) => {
            let best = null;
            for (const s of segs) {
              const dx = s.bx - s.ax, dy = s.by - s.ay;
              const len2 = dx * dx + dy * dy || 1;
              let t = ((x - s.ax) * dx + (y - s.ay) * dy) / len2;
              t = Math.max(0, Math.min(1, t));
              const qx = s.ax + dx * t, qy = s.ay + dy * t;
              const d = Math.hypot(x - qx, y - qy);
              if (d <= maxD && (!best || d < best.d)) best = { d, seg: s, qx, qy };
            }
            return best;
          };
          const angleDiff = (a, b) => {
            let d = Math.abs(a - b) % Math.PI;
            return Math.min(d, Math.PI - d);
          };
          const samples = [];
          for (const fl of featLines) {
            const pts = fl.coords.map((xy) => m.project(xy));
            for (let i = 1; i < pts.length; i++) {
              const a = pts[i - 1], b = pts[i];
              const len = Math.hypot(b.x - a.x, b.y - a.y);
              const n = Math.max(1, Math.ceil(len / 2));
              for (let k = 1; k <= n; k++) {
                const x = a.x + (b.x - a.x) * (k / n), y = a.y + (b.y - a.y) * (k / n);
                const dx = Math.hypot(x - centrePx.x, y - centrePx.y);
                if (dx > 120) continue; // the half-screen window around the finding
                const h = Math.atan2(b.y - a.y, b.x - a.x);
                const r = nearSeg(roadSegs, x, y, 80);
                const nm = nearSeg(nameSegs, x, y, 40);
                const ru = r ? Math.atan2(r.seg.by - r.seg.ay, r.seg.bx - r.seg.ax) : null;
                const mine = new Set(fl.routes.split(/[ ,]+/).filter(Boolean));
                const gd = nearSeg([...mine].flatMap((r) => guideByRoute.get(r) ?? []), x, y, 400);
                const gnm = gd ? nearSeg(nameSegs, gd.qx, gd.qy, 60) : null;
                const gf = nearSeg([...mine].flatMap((r) => gtfsByRoute.get(r) ?? []), x, y, 400);
                samples.push({
                  x: Math.round(x), y: Math.round(y), dxCentre: Math.round(dx),
                  roadPx: r ? +r.d.toFixed(1) : null, roadCls: r?.seg.cls ?? null,
                  roadDeg: r && ru !== null ? +(angleDiff(h, ru) / DEG).toFixed(1) : null,
                  name: nm?.seg.name ?? null, namePx: nm ? +nm.d.toFixed(1) : null,
                  guidePx: gd ? +gd.d.toFixed(1) : null, guideRoute: gd?.seg.route ?? null,
                  guideName: gnm?.seg.name ?? null,
                  gtfsPx: gf ? +gf.d.toFixed(1) : null, gtfsRoute: gf?.seg.route ?? null,
                });
              }
            }
          }
          const vals = (arr) => {
            const s = [...arr].filter((v) => v != null).sort((a, b) => a - b);
            if (!s.length) return null;
            const q = (f) => s[Math.min(s.length - 1, Math.floor(f * s.length))];
            return { n: s.length, p50: q(0.5), p90: q(0.9), max: s.at(-1) };
          };
          const withRoad = samples.filter((s) => s.roadPx != null);
          const offSamples = samples.filter((s) => s.roadPx == null || s.roadPx > 36);
          const runs = [];
          for (const s of offSamples) {
            const last = runs.at(-1);
            if (last && Math.hypot(last.at(-1).x - s.x, last.at(-1).y - s.y) <= 6) last.push(s);
            else runs.push([s]);
          }
          const offRuns = runs.map((r) => ({
            px: r.length * 2,
            at: r[Math.floor(r.length / 2)],
            maxRoadPx: Math.max(...r.map((s) => s.roadPx ?? 999)),
            names: [...new Set(r.map((s) => s.name).filter(Boolean))].slice(0, 4),
          })).sort((a, b) => b.px - a.px);
          const dirBad = withRoad.filter((s) => s.roadDeg != null && s.roadDeg > 15);
          return {
            zoom: m.getZoom(), centre: { lat: c.lat, lng: c.lng },
            drawing: window.sheetsZooms ? window.sheetsZooms.ids[window.sheetsZooms.zooms.filter((z) => z <= m.getZoom()).length - 1] : null,
            transitFeats, busRoutes: [...busRoutes].slice(0, 40),
            roads: roadSegs.length, names: nameSegs.length,
            samples: samples.length,
            roadPx: vals(samples.map((s) => s.roadPx)),
            shareRoad8: +(withRoad.filter((s) => s.roadPx <= 8).length / Math.max(1, samples.length)).toFixed(3),
            shareRoad36: +(withRoad.filter((s) => s.roadPx <= 36).length / Math.max(1, samples.length)).toFixed(3),
            directionDeg: vals(withRoad.map((s) => s.roadDeg)),
            guidePx: vals(samples.map((s) => s.guidePx)),
            shareGuide36: +(samples.filter((s) => s.guidePx != null && s.guidePx <= 36).length / Math.max(1, samples.length)).toFixed(3),
            gtfsPx: vals(samples.map((s) => s.gtfsPx)),
            shareGtfs36: +(samples.filter((s) => s.gtfsPx != null && s.gtfsPx <= 36).length / Math.max(1, samples.length)).toFixed(3),
            onRoadNotGuide: samples.filter((s) => s.roadPx != null && s.roadPx <= 8 && (s.guidePx == null || s.guidePx > 36)).length * 2,
            onRoadNotGtfs: samples.filter((s) => s.roadPx != null && s.roadPx <= 8 && (s.gtfsPx == null || s.gtfsPx > 36)).length * 2,
            roadNames: [...new Set(samples.map((s) => s.name).filter(Boolean))].slice(0, 20),
            guideNames: [...new Set(samples.map((s) => s.guideName).filter(Boolean))].slice(0, 20),
            shareDirOver15: +(dirBad.length / Math.max(1, withRoad.length)).toFixed(3),
            offPx: offSamples.length * 2,
            offRuns,
          };
        }, { p, gtfs });

        if (!(info.transitFeats > 0)) throw new Error(`transitFeats=${info.transitFeats} not >0`);
        if (Math.abs(info.zoom - p.zoom) > 0.05) throw new Error(`camera zoom ${info.zoom} != ${p.zoom}`);
        if (Math.abs(info.centre.lat - p.lat) > 0.001 || Math.abs(info.centre.lng - p.lon) > 0.001) {
          throw new Error(`centre ${info.centre.lat},${info.centre.lng} != ${p.lat},${p.lon}`);
        }
        await page.screenshot({ path: `${OUTDIR}/${id}.png` });
        out.push({ ...p, theme, id, url, ...info });
        console.log(id, 'drawing', info.drawing, 'transit', info.transitFeats, 'routes', info.busRoutes.join('/'),
          'samples', info.samples, 'roadPx', JSON.stringify(info.roadPx), 'share<=8', info.shareRoad8,
          'dir>15', info.shareDirOver15, 'guidePx', JSON.stringify(info.guidePx), 'shareGuide<=36', info.shareGuide36,
          'gtfsPx', JSON.stringify(info.gtfsPx), 'shareGtfs<=36', info.shareGtfs36,
          'onRoadNotGuide', info.onRoadNotGuide, 'onRoadNotGtfs', info.onRoadNotGtfs,
          'roadNames', info.roadNames.join('/'), 'guideNames', info.guideNames.join('/'),
          'offRuns', JSON.stringify(info.offRuns.map((r) => [r.px, r.at.x, r.at.y, r.maxRoadPx, r.names])));
      } catch (e) {
        out.push({ ...p, theme, id, url, error: String(e?.message ?? e) });
        console.log(id, 'ERROR', String(e?.message ?? e));
      } finally {
        await ctx?.close();
      }
    }
  }
} finally {
  await browser.close();
}
await writeFile(`${OUTDIR}/probe.json`, JSON.stringify(out, null, 2));
console.log('done', out.length);
