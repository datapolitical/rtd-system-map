// Issue #885: which GL programs does the first pinch into drawing 4 link, and on which engine?
//
//   node qa/885-handoff/probe.mjs [--browser chromium|webkit] [--out qa/885-handoff/<name>.json]
//
// Loads the built site at Union Station on drawing 3.5, then eases into drawing 4 with the
// browsers' WebGL2 context wrapped: every compileShader/linkProgram is timed and its shader
// source kept, so the handoff frame's programs can be listed and matched across engines.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, webkit, devices } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const BROWSER = arg('browser', 'chromium');
const BASE = (arg('url', `http://127.0.0.1:${process.env.PORT ?? 8788}`)).replace(/\/$/, '');
const OUT = path.resolve(arg('out', `qa/885-handoff/${BROWSER}.json`));
const UNION = { lat: 39.754278, lon: -105.001775 };

const RECORD = () => {
  window.__gl = { links: [], compiles: 0, compileMs: 0, linkMs: 0 };
  const proto = window.WebGL2RenderingContext?.prototype;
  if (!proto) return;
  const { shaderSource, createShader, attachShader, linkProgram, compileShader } = proto;
  const shaders = new WeakMap(), attached = new WeakMap();
  proto.createShader = function (type) { const s = createShader.call(this, type); if (s) shaders.set(s, { type }); return s; };
  proto.shaderSource = function (s, text) { if (shaders.has(s)) shaders.get(s).text = text; return shaderSource.call(this, s, text); };
  proto.attachShader = function (p, s) { attached.set(p, [...(attached.get(p) ?? []), shaders.get(s)]); return attachShader.call(this, p, s); };
  proto.compileShader = function (...a) { const t = performance.now(); const r = compileShader.apply(this, a); window.__gl.compiles++; window.__gl.compileMs += performance.now() - t; return r; };
  proto.linkProgram = function (p) {
    const t = performance.now();
    const r = linkProgram.call(this, p);
    const d = performance.now() - t;
    const of = (type) => (attached.get(p) ?? []).find((s) => s?.type === type)?.text ?? '';
    window.__gl.links.push({ at: Math.round(t), ms: Math.round(d * 10) / 10, vertex: of(this.VERTEX_SHADER), fragment: of(this.FRAGMENT_SHADER), zoom: window.sheetsMap?.getZoom() ?? null });
    window.__gl.linkMs += d;
    return r;
  };
};

const launcher = { chromium, webkit }[BROWSER];
if (!launcher) throw new Error(`unknown browser ${BROWSER}`);
const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
const browser = await launcher.launch(BROWSER === 'chromium' ? { args: chromiumArgs() } : {});
const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light', serviceWorkers: 'block' });
const page = await ctx.newPage();
await page.addInitScript(RECORD);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
try {
  await page.goto(`${BASE}/#15/${UNION.lat}/${UNION.lon}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 180_000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
  await page.waitForTimeout(Number(process.env.SETTLE ?? 2500));
  const before = await page.evaluate(() => ({ zoom: window.sheetsMap.getZoom(), drawing: window.__handoffDebug?.().active ?? null, links: window.__gl.links.length, compiles: window.__gl.compiles, programs: Object.keys(window.sheetsMap.painter?.programCache?.programs ?? {}).length, programKeys: Object.keys(window.sheetsMap.painter?.programCache?.programs ?? {}), warm: window.__programWarm?.state() }));
  await page.evaluate(() => {
    const cache = window.sheetsMap.painter.programCache;
    const original = cache.getProgram.bind(cache);
    window.__misses = [];
    cache.getProgram = (variant) => {
      const key = variant.name + (variant.programConfiguration ? variant.programConfiguration.cacheKey : '') +
        `/${variant.projectionShaderVariant.name}` + (variant.showOverdrawInspector ? '/overdraw' : '') +
        (variant.useTerrain ? '/terrain' : '') + (variant.defines ? `/${variant.defines.join('/')}` : '');
      if (!cache.programs[key]) window.__misses.push({ name: variant.name, key, binders: Object.fromEntries(Object.entries(variant.programConfiguration?.binders ?? {}).map(([p, b]) => [p, b.constructor.name])) });
      return original(variant);
    };
  });
  await page.evaluate(async () => {
    const map = window.sheetsMap;
    map.easeTo({ zoom: 16.25, duration: 1600, essential: true, easing: (t) => t });
    await new Promise((resolve) => { map.once('idle', resolve); setTimeout(resolve, 5000); });
  });
  const after = await page.evaluate(() => {
    const map = window.sheetsMap;
    const layers = map.getStyle().layers.filter((l) => /^(rail|bus|pair|station|stop-letter|letter|group-stop|name|route|landmark|hall|place|street|water|keep-off)/.test(l.id) && map.getLayer(l.id)).map((l) => l.id)
      .filter((id) => { try { return map.getLayoutProperty(id, 'visibility') !== 'none'; } catch { return false; } });
    let transit = 0;
    try { transit = map.queryRenderedFeatures({ layers }).length; } catch (e) { transit = -1; }
    return { zoom: map.getZoom(), drawing: window.__handoffDebug?.().active ?? null, links: window.__gl.links, compiles: window.__gl.compiles, compileMs: Math.round(window.__gl.compileMs), linkMs: Math.round(window.__gl.linkMs), transit, misses: window.__misses };
  });
  await page.screenshot({ path: OUT.replace(/\.json$/, '.png') });
  const result = { browser: BROWSER, before, after, errors: errors.slice(0, 10) };
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(result));
  const handoff = after.links.filter((l) => l.zoom != null && l.zoom >= 15.9 && l.zoom <= 16.1);
  console.log(JSON.stringify({ browser: BROWSER, before, after: { ...after, links: after.links.length }, handoffLinks: handoff.map((l) => ({ at: l.at, ms: l.ms, zoom: l.zoom, vertex: l.vertex.split('\n').find((x) => x.startsWith('#include') || x.startsWith('//')) ?? l.vertex.slice(0, 80), fragLen: l.fragment.length })) }, null, 1));
} finally {
  await ctx.close();
  await browser.close();
}
