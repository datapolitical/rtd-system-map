// #1035 probe: cheap per-frame log of the drawing handoff's own state and the
// sheet/ground tiles each drawing has loaded. Cold vs warm tells a loading-speed
// race from a churn/logic bug:
//   - COLD_FAST: from z8.75, sweep to z16.5 in 7000 ms (the zoom-sweep check's motion)
//   - STEP: jumpTo each drawing's own zoom and let it settle (warms every drawing)
//   - WARM_FAST: back to z8.75, the same 7000 ms sweep on a warm cache
//   - WARM_SLOW: back to z8.75, the same sweep in 30000 ms
//   - SETTLED_Z16
// Per frame it reads window.__handoffDebug() and the tile managers only (cheap);
// the expensive queryRenderedFeatures and a tile-state dump run once per band.
// It does not change the page.
import { DRAWINGS, drawingAt } from '../../public/js/sheets/style.js';
import { test, expect } from './sheets-fixture.mjs';

async function hub(page) {
  const { hub: h } = await (await page.request.get('/data/sheets.json')).json();
  return h;
}

test('1035: handoff state, loaded sheet tiles and rendered transit per frame', async ({ sheetPage }) => {
  test.setTimeout(500_000);
  const { page, theme } = sheetPage;
  const [lon, lat] = await hub(page);
  const IDS = DRAWINGS.map((d) => d.id);
  await sheetPage.goto(`#8.75/${lat}/${lon}`);
  await sheetPage.settled();
  // All drawings' layers and sources are installed on the map's first idle.
  await page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 120_000 });

  // Install the snapshot helper once on the page.
  await page.evaluate((IDS) => {
    const tileLine = (m) => {
      if (!m) return 'none';
      let loaded = 0, total = 0;
      for (const tid of m.getIds()) {
        const t = m.getTileByID(tid);
        if (!t || t.holdingForSymbolFade?.()) continue;
        total++;
        if (t.hasData?.()) loaded++;
      }
      return `${m.used ? 'U' : '-'}${loaded}/${total}`;
    };
    const tileDetail = (m) => (m ? m.getIds().map((tid) => {
      const t = m.getTileByID(tid);
      return `${t?.tileID?.key ?? tid}:${t?.state ?? '?'}${t?.hasData?.() ? 'D' : ''}`;
    }).join(',') : 'none');
    window.__probe1035Snap = (ids, deep) => {
      const map = window.sheetsMap;
      const d = window.__handoffDebug?.() ?? {};
      const managers = map.style.tileManagers;
      const tiles = {};
      for (const id of ids) {
        const g = tileLine(managers[`ground-${id}`]);
        const s = tileLine(managers[`sheet-${id}`]);
        if (g !== 'none' || s !== 'none') {
          if (/^U/.test(g) || /^U/.test(s) || /[1-9]/.test(g + s)) tiles[id] = `g${g} s${s}`;
        }
      }
      const out = {
        zoom: +map.getZoom().toFixed(3),
        active: d.active ?? null, target: d.target ?? null,
        needed: d.needed ?? null, best: d.best ?? null,
        atEdge: d.atEdge ?? null, rest: d.rest ?? null, settling: d.settling ?? null,
        tiles,
      };
      // The target drawing's own sheet tiles, every frame: same keys loading means
      // no churn; new keys each frame means they are dropped and re-created.
      const tm = managers[`sheet-${d.target}`];
      if (tm) out.targetTiles = tm.getIds().map((tid) => {
        const t = tm.getTileByID(tid);
        return `${t?.tileID?.key ?? tid}:${t?.state ?? '?'}${t?.hasData?.() ? 'D' : ''}`;
      }).join(',');
      if (deep) {
        out.areTilesLoaded = map.areTilesLoaded?.() ?? null;
        out.detail = {};
        for (const id of ids) {
          for (const kind of ['ground', 'sheet']) {
            const m = managers[`${kind}-${id}`];
            if (m?.used) out.detail[`${kind}-${id}`] = tileDetail(m);
          }
        }
        const transitLayers = map.getStyle().layers
          .filter((l) => l.type !== 'background' && l.source
            && /^(sheet-|routes?-|bus|rail|pair)/.test(String(l.source)) && !/^ground/.test(String(l.source)))
          .map((l) => l.id);
        const srcs = new Set();
        let features = 0;
        try { for (const f of map.queryRenderedFeatures({ layers: transitLayers })) { features++; if (f.source) srcs.add(f.source); } } catch {}
        out.features = features;
        out.sources = [...srcs].sort();
      }
      return out;
    };
  }, IDS);

  // Return the camera to the sweep start and let it settle.
  const reset = () => page.evaluate(async () => {
    const map = window.sheetsMap;
    map.jumpTo({ zoom: 8.75 });
    await Promise.race([
      new Promise((resolve) => map.once('idle', resolve)),
      new Promise((resolve) => setTimeout(resolve, 20000)),
    ]);
  });

  const sweep = (duration) => page.evaluate(async ({ ids, duration }) => {
    const map = window.sheetsMap;
    const canvas = map.getCanvas();
    const copy = document.createElement('canvas');
    copy.width = 32;
    copy.height = Math.max(1, Math.round(32 * canvas.clientHeight / canvas.clientWidth));
    const ctx = copy.getContext('2d', { willReadFrequently: true });
    const hex = map.getPaintProperty('ground', 'background-color');
    const bg = /^#[0-9a-f]{6}$/i.test(String(hex)) ? hex : null;
    const rgb = bg ? [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16)) : null;
    const ink = () => {
      if (!rgb) return -1;
      ctx.drawImage(canvas, 0, 0, copy.width, copy.height);
      const { data } = ctx.getImageData(0, 0, copy.width, copy.height);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (Math.abs(data[i] - rgb[0]) + Math.abs(data[i + 1] - rgb[1]) + Math.abs(data[i + 2] - rgb[2]) > 6) n++;
      }
      return n;
    };
    const frames = [];
    const deepDone = new Set();
    const measure = () => {
      if (!map.isZooming()) return;
      const tgt = window.__handoffDebug?.().target;
      const deep = tgt !== undefined && tgt !== null && !deepDone.has(tgt);
      if (deep) deepDone.add(tgt);
      const s = window.__probe1035Snap(ids, deep);
      s.ink = ink();
      frames.push(s);
    };
    map.on('render', measure);
    const ended = new Promise((resolve) => map.once('moveend', resolve));
    map.easeTo({ zoom: 16.5, duration, easing: (t) => t });
    await ended;
    map.off('render', measure);
    return frames;
  }, { ids: IDS, duration });

  const settle = async (zoom, label) => page.evaluate(async ({ zoom, ids, label }) => {
    const map = window.sheetsMap;
    map.jumpTo({ zoom });
    await Promise.race([
      new Promise((resolve) => map.once('idle', resolve)),
      new Promise((resolve) => setTimeout(resolve, 20000)),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const s = window.__probe1035Snap(ids, true);
    s.label = label;
    return s;
  }, { zoom, ids: IDS, label });

  const log = (tag, frames) => {
    console.log(`1035 [${theme}] ${tag} frames=${frames.length}`);
    for (const f of frames) console.log(`1035 [${theme}] ${tag}_FRAME ${JSON.stringify(f)}`);
  };

  const coldFast = await sweep(7000);
  log('COLD_FAST', coldFast);
  expect(coldFast.length, 'cold sweep frames').toBeGreaterThan(0);

  // Warm every drawing at its own zoom.
  const stepped = [];
  for (const drawing of DRAWINGS.filter((d) => d.zoom >= 10)) {
    const s = await settle(drawing.zoom, `step-z${drawing.zoom}`);
    s.expected = drawingAt(drawing.zoom).id;
    stepped.push(s);
    console.log(`1035 [${theme}] STEP ${JSON.stringify(s)}`);
  }
  await reset();
  const warmFast = await sweep(7000);
  log('WARM_FAST', warmFast);
  await reset();
  const warmSlow = await sweep(30000);
  log('WARM_SLOW', warmSlow);

  const at16 = await settle(16, 'settled-z16');
  console.log(`1035 [${theme}] SETTLED_Z16 ${JSON.stringify(at16)}`);

  await test.info().attach(`1035-${theme}-probe.json`, {
    body: JSON.stringify({ coldFast, warmFast, warmSlow, at16, stepped }, null, 1),
    contentType: 'application/json',
  });

  const noInk = coldFast.filter((f) => !(f.ink > 0));
  const checkpoints = coldFast.filter((f) => f.features !== undefined);
  const noFeatures = checkpoints.filter((f) => !(f.features > 0));
  const actives = (fs) => [...new Set(fs.map((f) => f.active))].join(',');
  console.log(`1035 [${theme}] SUMMARY coldFast=${coldFast.length}(${actives(coldFast)}) warmFast=${warmFast.length}(${actives(warmFast)}) warmSlow=${warmSlow.length}(${actives(warmSlow)}) noInk=${noInk.length} checkpoints=${checkpoints.length} noFeatures=${noFeatures.length}`);
  expect(noInk.map((f) => f.zoom), 'sweep frames with no ink').toEqual([]);
  expect(noFeatures.map((f) => f.zoom), 'checkpoint frames with no rendered transit').toEqual([]);
});
