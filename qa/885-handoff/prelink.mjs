// Prototype for #885: can the map's own GL context pre-link drawing 4's programs at idle,
// so the first pinch into drawing 4 links nothing?
//
//   node qa/885-handoff/prelink.mjs [--browser chromium] [--drawing 4]
//
// Loads the built site at Union Station on drawing 3.5, waits idle, constructs the real
// ProgramConfigurations for the next drawing's layers (the class comes from a live bucket),
// calls the map's own programCache for every missing (shader, configuration) pair, then pinches
// to drawing 4 and reports which programs were still linked on the way.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';
import { chromiumArgs } from '../../scripts/lib/browser-args.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const BASE = (arg('url', `http://127.0.0.1:${process.env.PORT ?? 8788}`)).replace(/\/$/, '');
const OUT = path.resolve(arg('out', 'qa/885-handoff/prelink.json'));
const UNION = { lat: 39.754278, lon: -105.001775 };

const RECORD = () => {
  window.__gl = { links: [], compiles: 0, linkMs: 0 };
  const proto = window.WebGL2RenderingContext?.prototype;
  if (!proto) return;
  const { shaderSource, createShader, attachShader, linkProgram, compileShader } = proto;
  const shaders = new WeakMap(), attached = new WeakMap();
  proto.createShader = function (type) { const s = createShader.call(this, type); if (s) shaders.set(s, { type }); return s; };
  proto.shaderSource = function (s, text) { if (shaders.has(s)) shaders.get(s).text = text; return shaderSource.call(this, s, text); };
  proto.attachShader = function (p, s) { attached.set(p, [...(attached.get(p) ?? []), shaders.get(s)]); return attachShader.call(this, p, s); };
  proto.compileShader = function (...a) { window.__gl.compiles++; return compileShader.apply(this, a); };
  proto.linkProgram = function (p) {
    const t = performance.now();
    const r = linkProgram.call(this, p);
    const of = (type) => (attached.get(p) ?? []).find((s) => s?.type === type)?.text ?? '';
    window.__gl.links.push({ at: Math.round(t), ms: Math.round((performance.now() - t) * 10) / 10, zoom: window.sheetsMap?.getZoom() ?? null, vertex: of(this.VERTEX_SHADER), fragment: of(this.FRAGMENT_SHADER) });
    return r;
  };
};

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;
const browser = await chromium.launch({ args: chromiumArgs() });
const ctx = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light', serviceWorkers: 'block' });
const page = await ctx.newPage();
await page.addInitScript(RECORD);
try {
  await page.goto(`${BASE}/#15/${UNION.lat}/${UNION.lon}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 180_000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120_000 });
  await page.waitForTimeout(2000);

  const pre = await page.evaluate(() => {
    const map = window.sheetsMap;
    const painter = map.painter;
    const cache = painter.programCache;
    const original = cache.getProgram.bind(cache);
    const projection = map.style.projection;
    const variant = { name: projection.shaderVariantName, define: projection.shaderDefine, prelude: projection.shaderPreludeCode };
    window.__projectionVariant = variant;
    // The real ProgramConfigurationSet class, from a live bucket.
    const layers = Array.isArray(map.style._layers) ? map.style._layers : Object.values(map.style._layers);
    let SetCtor = null;
    for (const tm of Object.values(map.style.tileManagers)) {
      for (const id of tm.getIds()) {
        const tile = tm.getTileByID(id);
        const bucket = tile?.getBucket?.(layers.find((l) => l.source === tm.id && tm.getSource().type === 'vector'));
        if (bucket?.programConfigurations) { SetCtor = bucket.programConfigurations.constructor; break; }
      }
      if (SetCtor) break;
    }
    if (!SetCtor) return { error: 'no live bucket to borrow ProgramConfigurationSet from' };
    const drawing = 4;
    const zoom = Math.floor(drawing);
    const config = (layer, filter, z = zoom) => new SetCtor([layer], z, filter).get(layer.id);
    const probe = config(layers[0]);
    if (typeof probe.getBinderAttributes !== 'function') return { error: `borrowed class is not ProgramConfigurationSet: ${SetCtor.name} -> ${Object.keys(probe)}` };
    const wanted = [];
    const add = (name, c) => wanted.push({ name, config: c, key: name + c.cacheKey });
    for (const [drawing, zoom] of [[3.5, 15], [4, 16]]) {
      for (const layer of layers) {
        if (!layer.id.endsWith(`-${drawing}`)) continue;
        if (layer.type === 'symbol') {
          const text = layer.layout.get('text-field');
          const icon = layer.layout.get('icon-image');
          if (text !== undefined && text !== null) add('symbolSDF', config(layer, (p) => p.startsWith('text'), zoom));
          if (icon !== undefined && icon !== null) {
            add('symbolIcon', config(layer, (p) => p.startsWith('icon'), zoom));
            add('symbolSDF', config(layer, (p) => p.startsWith('icon'), zoom));
          }
        } else if (layer.type === 'line') {
          const val = (name) => { const v = layer.paint.get(name); return v && typeof v.constantOr === 'function' ? v.constantOr(null) : v ?? null; };
          const dash = val('line-dasharray');
          const pattern = val('line-pattern');
          const gradient = val('line-gradient');
          add(pattern ? 'linePattern' : dash && gradient ? 'lineGradientSDF' : dash ? 'lineSDF' : gradient ? 'lineGradient' : 'line', config(layer, undefined, zoom));
        } else if (['circle', 'fill', 'background'].includes(layer.type)) {
          add(layer.type, config(layer, undefined, zoom));
        }
      }
    }
    const existing = new Set(Object.keys(cache.programs));
    const linked = [];
    for (const w of wanted) {
      const k = w.name + w.config.cacheKey + `/${window.__projectionVariant.name}`;
      if (existing.has(k)) continue;
      try {
        original({ name: w.name, programConfiguration: w.config, projectionShaderVariant: window.__projectionVariant, showOverdrawInspector: false, useTerrain: false, defines: [] });
        existing.add(k);
        linked.push(k);
      } catch (e) { linked.push(`FAILED ${k}: ${e}`); }
    }
    return { cachedKeys: Object.keys(cache.programs).length, wanted: wanted.length, wantedKeys: [...new Set(wanted.map((w) => w.key))], linked: linked.length, links: linked };
  });
  console.log('prelink', JSON.stringify(pre, null, 1));
  const before = await page.evaluate(() => window.__gl.links.length);
  await page.evaluate(() => {
    const cache = window.sheetsMap.painter.programCache;
    const original = cache.getProgram.bind(cache);
    window.__misses = [];
    cache.getProgram = (variant) => {
      const key = variant.name + (variant.programConfiguration ? variant.programConfiguration.cacheKey : '') +
        `/${variant.projectionShaderVariant.name}` + (variant.showOverdrawInspector ? '/overdraw' : '') +
        (variant.useTerrain ? '/terrain' : '') + (variant.defines ? `/${variant.defines.join('/')}` : '');
      if (!cache.programs[key]) window.__misses.push({
        name: variant.name, key,
        binders: Object.fromEntries(Object.entries(variant.programConfiguration?.binders ?? {}).map(([p, b]) => [p, b.constructor.name])),
      });
      return original(variant);
    };
  });
  await page.evaluate(async () => {
    const map = window.sheetsMap;
    map.easeTo({ zoom: 16.25, duration: 1600, essential: true, easing: (t) => t });
    await new Promise((resolve) => { map.once('idle', resolve); setTimeout(resolve, 5000); });
  });
  const after = await page.evaluate(() => ({ drawing: window.__handoffDebug?.().active ?? null, links: window.__gl.links.slice(-10), misses: window.__misses, transit: (() => { try { return window.sheetsMap.queryRenderedFeatures().length; } catch { return -1; } })() }));
  const owners = await page.evaluate(() => {
    const map = window.sheetsMap;
    const layers = Array.isArray(map.style._layers) ? map.style._layers : Object.values(map.style._layers);
    let SetCtor = null;
    for (const tm of Object.values(map.style.tileManagers)) for (const id of tm.getIds()) {
      const bucket = tm.getTileByID(id)?.getBucket?.(layers.find((l) => l.source === tm.id));
      if (bucket?.programConfigurations) { SetCtor = bucket.programConfigurations.constructor; break; }
      if (SetCtor) break;
    }
    const config = (layer, filter) => new SetCtor([layer], 16, filter).get(layer.id);
    const zoom = 16;
    const wanted = new Set(window.__misses.map((m) => m.key));
    const found = {};
    for (const layer of layers) {
      const pairs = layer.type === 'symbol'
        ? [['symbolSDF', config(layer, (p) => p.startsWith('text'), zoom)], ['symbolTextAndIcon', config(layer, (p) => p.startsWith('text'))], ['symbolIcon', config(layer, (p) => p.startsWith('icon'), zoom)], ['symbolSDF', config(layer, (p) => p.startsWith('icon'))]]
        : [['line', config(layer)], ['lineSDF', config(layer)], [layer.type, config(layer)]];
      for (const [name, c] of pairs) {
        const key = name + c.cacheKey;
        if (wanted.has(key)) (found[key] ??= []).push(layer.id);
      }
    }
    return found;
  });
  console.log('links after idle prelink:', after.links.length, 'drawing', after.drawing);
  for (const l of after.links) console.log(' ', l.at, l.zoom, (l.vertex.match(/#define HAS_UNIFORM_\w+/g) || []).join(' '));
  await page.screenshot({ path: OUT.replace(/\.json$/, '.png') });
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify({ pre, before, after, owners }));
} finally {
  await ctx.close();
  await browser.close();
}
