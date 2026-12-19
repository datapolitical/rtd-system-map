// Phone captures for #954 (labels under the phone's buttons, words cut at the screen edge).
// 390x844 Chromium, light and dark, from a local dev server (or --base URL).
// Run: node qa/954-phone-edges/capture.mjs --out qa/954-phone-edges/before
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const only = opt('--only')?.split(',');
const base = (opt('--base') ?? process.env.RTD_SITE_URL ?? `http://127.0.0.1:${process.env.PORT ?? 8788}/`).replace(/\/?$/, '/');
// The copied tiles on disk are loose .pbf cut from public/data; the committed index.html
// still stamps another build's packed archives, so ask for the loose tiles.
const loose = '?tiles=loose';
const out = new URL(`./${opt('--out') ?? 'before'}/`, import.meta.url);
const VIEWS = [
  { id: 'opening' },
  { id: 'regional', zoom: 9, lat: 39.74, lon: -104.99 },
  { id: 'district', zoom: 11, lat: 39.745, lon: -104.995 },
  { id: 'downtown', zoom: 12, lat: 39.7529, lon: -105.0002 },
  { id: 'union', zoom: 14, lat: 39.7529, lon: -105.0002 },
  { id: 'civic', zoom: 14, lat: 39.7406, lon: -104.9878 },
];
const THEMES = ['light', 'dark'];
const views = VIEWS.filter((v) => !only || only.includes(v.id));

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
for (const theme of THEMES) {
  for (const v of views) {
    const context = await browser.newContext({
      browserName: 'chromium',
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      colorScheme: theme,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    const url = v.zoom ? `${base}${loose}#${v.zoom}/${v.lat}/${v.lon}` : `${base}${loose}`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 120_000 }).catch(() => {});
    await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 120_000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const facts = await page.evaluate(() => {
      const m = window.sheetsMap;
      const counts = {};
      for (const l of m.getStyle().layers) {
        const base = l.id.replace(/-\d+(\.\d+)?$/, '');
        if (!/^(rail|bus|station|letter|name|pointer|hall|live-)/.test(base)) continue;
        let n = 0;
        try { n = m.queryRenderedFeatures({ layers: [l.id] }).length; } catch { n = -1; }
        counts[base] = (counts[base] ?? 0) + Math.max(0, n);
      }
      const controls = {};
      for (const id of ['#finder .bar', '#steps', '#theme-toggle', '#locate-toggle', '#mode-control', '#key-toggle', '#credit']) {
        const el = document.querySelector(id);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        controls[id] = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }
      return { camera: { zoom: m.getZoom(), center: m.getCenter().toArray() }, counts, controls };
    });
    const transit = Object.entries(facts.counts).filter(([k]) => /^(rail|bus|station|letter|name)/.test(k)).reduce((n, [, v]) => n + v, 0);
    const file = `${v.id}-${theme}.png`;
    await page.screenshot({ path: new URL(file, out).pathname });
    if (!(transit > 0)) throw new Error(`${v.id} ${theme}: no transit drawn (${JSON.stringify(facts.counts)}) errors=${JSON.stringify(errors)}`);
    manifest.push({ id: v.id, theme, url, ...facts, transit, errors, file });
    console.log(`${v.id} ${theme}: z${facts.camera.zoom.toFixed(2)} transit=${transit} errors=${errors.length}`);
    await context.close();
  }
}
await browser.close();
await writeFile(new URL('manifest.json', out), JSON.stringify(manifest, null, 2) + '\n');
