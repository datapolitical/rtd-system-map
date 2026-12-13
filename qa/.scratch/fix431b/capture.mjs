// Fix431 captures: before|after. Real data, phone viewports.
// Usage: node qa/.scratch/fix431/capture.mjs before|after [only-key ...]
import { chromium, devices } from '@playwright/test';
import fs from 'node:fs';

const BASE = 'http://127.0.0.1:8788';
const phase = process.argv[2] ?? 'before';
const only = new Set(process.argv.slice(3));
const OUT = 'qa/.scratch/fix431b';
fs.mkdirSync(OUT, { recursive: true });
const UNION = '#14/39.7536/-105.00067';
const COLFAX = '#14/39.7465/-104.9925';
const phone = { ...devices['iPhone 14'], browserName: 'chromium' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];

async function settle(page) {
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap && !window.sheetsMap.isMoving() && window.sheetsMap.loaded(), null, { timeout: 90000 });
  await page.waitForTimeout(800);
  await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.loaded(), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(700);
}

const probeSrc = () => {
  const m = window.sheetsMap, k = document.querySelector('#key');
  if (!m || !k) return null;
  const kr = k.getBoundingClientRect(), box = m.getContainer().getBoundingClientRect();
  const rect = [kr.left - box.left, kr.top - box.top, kr.right - box.left, kr.bottom - box.top];
  const layers = m.getStyle().layers.map((l) => l.id);
  const pick = (re) => layers.filter((id) => re.test(id) && m.getLayer(id));
  const inKey = (ids) => ids.length ? m.queryRenderedFeatures([[rect[0], rect[1]], [rect[2], rect[3]]], { layers: ids }).map((f) => ({ layer: f.layer?.id, props: f.properties, geom: f.geometry?.type, coords: JSON.stringify(f.geometry?.coordinates ?? '').slice(0, 120) })) : [];
  // station-name source features whose bx box meets key rect (independent of rendered/filter)
  const n = window.sheetsDrawing;
  let srcNames = [];
  try {
    const feats = ['0', '1', '1.5', '2', '2.5', '3', '3.5', '4'].flatMap((d) => { try { return m.querySourceFeatures(`sheet-${d}`, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] }).map((f) => ({ f, src: d })); } catch { return []; } });
    srcNames = feats.filter(({ f }) => {
      const bx = String(f.properties.bx ?? '').split(',').map(Number);
      if (bx.length !== 4 || bx.some((v) => !Number.isFinite(v))) return false;
      const p = m.project(f.geometry.coordinates);
      const b = { left: p.x + bx[0] - 3, top: p.y + bx[1] - 3, right: p.x + bx[2] + 3, bottom: p.y + bx[3] + 3 };
      return b.left < rect[2] && b.right > rect[0] && b.top < rect[3] && b.bottom > rect[1];
    }).map(({ f, src }) => ({ src, nid: f.properties.nid, name: f.properties.name, alt: f.properties.alt ?? '', railAlt: f.properties.railAlt ?? '', under: f.properties.under ?? '', railUnder: f.properties.railUnder ?? '', bx: f.properties.bx }));
  } catch (e) { srcNames = [{ error: String(e).slice(0, 200) }]; }
  // source bus-label lines / stacks with a projected vertex in key rect expanded 24px, and place/hall points
  let srcOther = [];
  try {
    const srcs = ['0', '1', '1.5', '2', '2.5', '3', '3.5', '4'].map((d) => `sheet-${d}`);
    const near = (coords) => {
      const pts = [];
      const walk = (c) => { if (typeof c[0] === 'number') pts.push(c); else c.forEach(walk); };
      walk(coords);
      return pts.some((c) => { const p = m.project(c); return p.x > rect[0] - 24 && p.x < rect[2] + 24 && p.y > rect[1] - 24 && p.y < rect[3] + 24; });
    };
    for (const f of srcs.flatMap((s) => { try { return m.querySourceFeatures(s, { sourceLayer: '_geojsonTileLayer' }); } catch { return []; } })) {
      const kd = f.properties.kind;
      if (!['bus-label', 'bus-stack', 'hall-label'].includes(kd)) continue;
      if (near(f.geometry.coordinates)) srcOther.push({ kind: kd, label: f.properties.label ?? f.properties.text, geom: f.geometry.type });
    }
    // place names from ground
    for (const f of m.querySourceFeatures('ground', { sourceLayer: 'place' })) {
      if (f.geometry.type !== 'Point') continue;
      const p = m.project(f.geometry.coordinates);
      if (p.x > rect[0] - 90 && p.x < rect[2] + 90 && p.y > rect[1] - 20 && p.y < rect[3] + 20) srcOther.push({ kind: 'place', name: f.properties.name, cls: f.properties.class, rank: f.properties.rank, px: [Math.round(p.x), Math.round(p.y)] });
    }
  } catch (e) { srcOther = [{ error: String(e).slice(0, 200) }]; }
  let filters = {};
  for (const id of pick(/^(name-3|letter-3|letter-chip-3)$/)) { try { const s = JSON.stringify(m.getFilter(id)); const mm = s.match(/"nid"[\s\S]*$/); filters[id] = mm ? mm[0].slice(0, 400) : ('no-nid-clause len=' + s.length); } catch (e) { filters[id] = String(e); } }
  return {
    center: m.getCenter().toArray(), zoom: m.getZoom(),
    keySlot: k.dataset.slot ?? null, keyOff: k.classList.contains('off'), keyRect: rect.map(Math.round),
    keyText: k.textContent.replace(/\s+/g, ' ').trim().slice(0, 200),
    renderedInKey: {
      names: inKey(pick(/^(place-|name-|hall-label-|landmark-\d+$)/)),
      letters: inKey(pick(/^(letter-|letter-chip-)/)),
      routes: inKey(pick(/^(bus-number-|bus-stack-|picked-number-|picked-stack-)/)),
      alerts: inKey(pick(/^live-alert-/)),
    },
    srcStationNamesInKey: srcNames,
    srcOtherInKey: srcOther,
    filters,
    globalState: (() => { try { return m.getGlobalState(); } catch { return null; } })(),
  };
};

async function shot(page, file, extra = {}) {
  await page.waitForTimeout(600);
  const info = await page.evaluate(probeSrc).catch((e) => ({ error: String(e).slice(0, 300) }));
  await page.screenshot({ path: `${OUT}/${file}` });
  manifest.push({ file, ...extra, probe: info });
  console.log(file, JSON.stringify({ slot: info?.keySlot, rect: info?.keyRect, names: info?.renderedInKey?.names?.map((x) => x.props.name ?? x.props.text), letters: info?.renderedInKey?.letters?.length, routes: info?.renderedInKey?.routes?.map((x) => x.props.label), alerts: info?.renderedInKey?.alerts?.length, srcNames: info?.srcStationNamesInKey?.map((x) => x.nid + ':' + (x.name ?? x.error)), srcOther: info?.srcOtherInKey }));
  return info;
}

async function makePage(w, h, theme) {
  const ctx = await browser.newContext({ ...phone, viewport: { width: w, height: h }, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)));
  return { ctx, page };
}

// (a) pan case: 390x844 light Union, then panBy([0,160])
if (!only.size || only.has('pan')) {
  const { ctx, page } = await makePage(390, 844, 'light');
  await page.goto(`${BASE}/?theme=light&qa=1${UNION}`);
  await settle(page);
  await page.waitForFunction(() => { const k = document.querySelector('#key'); return k && !k.classList.contains('off'); }, null, { timeout: 15000 }).catch(() => {});
  await shot(page, `${phase}-a-pan-390x844-light-before-pan.png`, { scenario: 'pan-before' });
  await page.evaluate(() => { const m = window.sheetsMap; m.panBy([0, 160], { duration: 0 }); });
  await settle(page);
  await page.waitForTimeout(1200);
  await settle(page);
  await shot(page, `${phase}-a-pan-390x844-light-after-pan.png`, { scenario: 'pan-after [0,160]' });
  // also record a second settle (oscillation check): slot now vs after another idle wait
  const s1 = await page.evaluate(() => document.querySelector('#key')?.dataset.slot);
  await page.waitForTimeout(1500);
  const s2 = await page.evaluate(() => document.querySelector('#key')?.dataset.slot);
  console.log('pan slot settle1/settle2', s1, s2);
  manifest.push({ file: `${phase}-a-pan-390x844-light-after-pan.png`, scenario: 'pan slot stability', slot1: s1, slot2: s2 });
  await ctx.close();
}

// (b) route label: Union 375 light+dark Network static (both 667 and 844 heights: gate 482's 375 framing is not the #431 one)
if (!only.size || only.has('route')) {
  for (const [w, h] of [[375, 667], [375, 844], [390, 844]]) {
    for (const theme of ['light', 'dark']) {
      const { ctx, page } = await makePage(w, h, theme);
      await page.goto(`${BASE}/?theme=${theme}&qa=1${UNION}`);
      await settle(page);
      await page.waitForFunction(() => { const k = document.querySelector('#key'); return k && !k.classList.contains('off'); }, null, { timeout: 15000 }).catch(() => {});
      await shot(page, `${phase}-b-route-${w}x${h}-${theme}-network.png`, { scenario: 'route-label', theme, size: `${w}x${h}` });
      await ctx.close();
    }
  }
}

// (c) regressions: static Union 390 light+dark network; Colfax Live toggle light+dark 375
if (!only.size || only.has('regress')) {
  for (const theme of ['light', 'dark']) {
    const { ctx, page } = await makePage(390, 844, theme);
    await page.goto(`${BASE}/?theme=${theme}&qa=1${UNION}`);
    await settle(page);
    await page.waitForFunction(() => { const k = document.querySelector('#key'); return k && !k.classList.contains('off'); }, null, { timeout: 15000 }).catch(() => {});
    await shot(page, `${phase}-c-union-390x844-${theme}-network.png`, { scenario: 'union-static', theme });
    await ctx.close();
  }
  for (const theme of ['light', 'dark']) {
    const { ctx, page } = await makePage(375, 667, theme);
    await page.goto(`${BASE}/?theme=${theme}&qa=1${COLFAX}`);
    await settle(page);
    await page.waitForFunction(() => { const k = document.querySelector('#key'); return k && !k.classList.contains('off'); }, null, { timeout: 15000 }).catch(() => {});
    await shot(page, `${phase}-c-colfax-375x667-${theme}-network.png`, { scenario: 'colfax-net', theme });
    // toggle Live on via button if present
    const pressed = await page.evaluate(() => document.querySelector('#live-button')?.getAttribute('aria-pressed'));
    console.log('live pressed before', theme, pressed);
    if (pressed !== 'true') await page.click('#live-button').catch((e) => console.log('live click err', String(e).slice(0, 200)));
    await page.waitForFunction(() => window.sheetsMap?.getSource('live-alerts'), null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(2500);
    await settle(page);
    await shot(page, `${phase}-c-colfax-375x667-${theme}-live.png`, { scenario: 'colfax-live', theme });
    // toggle back off
    await page.click('#live-button').catch(() => {});
    await page.waitForTimeout(1500);
    await settle(page);
    await shot(page, `${phase}-c-colfax-375x667-${theme}-network-again.png`, { scenario: 'colfax-live-off', theme });
    await ctx.close();
  }
}

fs.writeFileSync(`${OUT}/manifest-${phase}.json`, JSON.stringify(manifest, null, 2));
await browser.close();
console.log(`wrote manifest-${phase}.json entries=${manifest.length}`);
