// Before/after phone captures for the 2026-12-18 scorecard fixes.
// 390x844 Chromium (iPhone 14 profile), light and dark, at the places the
// scorecard names, from a local dev server (or --base URL).
// Run: node qa/scorecard-fixes/capture.mjs --out qa/scorecard-fixes/before
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';
import { quietFaults } from '../lib/faults.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const only = opt('--only')?.split(',');
const base = opt('--base') ?? process.env.RTD_SITE_URL ?? 'http://127.0.0.1:8788/';
const out = new URL(`./${opt('--out') ?? 'before'}/`, import.meta.url);
const VIEWS = [
  // The whole district: N and W should carry a letter at their ends (#7).
  { id: 'regional', zoom: 9, lat: 39.74, lon: -104.99 },
  // 48th Ave / Brighton Blvd: the N chip covers the name (#5).
  { id: 'brighton', zoom: 11, lat: 39.784871, lon: -104.96828 },
  // Downtown: bus-number contrast (#3) and a name at the top chrome (#8).
  { id: 'downtown', zoom: 12, lat: 39.7529, lon: -105.0002 },
  // Live: the badge pile (#2).
  { id: 'live', zoom: 12, lat: 39.749, lon: -104.995, mode: 'live' },
];
const THEMES = ['light', 'dark'];
const views = VIEWS.filter((v) => !only || only.includes(v.id));

const phone = { ...devices['iPhone 14'] };
delete phone.defaultBrowserType;

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
for (const theme of THEMES) {
  for (const v of views) {
    const context = await browser.newContext({ ...phone, colorScheme: theme });
    const page = await context.newPage();
    await quietFaults(page);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    const url = `${base}#${v.zoom}/${v.lat}/${v.lon}${v.mode ? `?mode=${v.mode}` : ''}`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 120_000 });
    await page.waitForFunction(() => Boolean(window.sheetsReady), null, { timeout: 120_000 }).catch(() => {});
    await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 120_000 }).catch(() => {});
    // The drawing's own features must be in the loaded tiles before counts mean anything.
    await page.waitForFunction(() => ['sheet-0', 'sheet-1', 'sheet-2', 'sheet-3', 'sheet-4']
      .some((id) => (window.sheetsMap?.querySourceFeatures(id)?.length ?? 0) > 0), null, { timeout: 120_000 }).catch(() => {});
    if (v.mode === 'live') {
      await page.waitForFunction(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') === 'true', null, { timeout: 60_000 }).catch(() => {});
      await page.waitForFunction(() => (window.sheetsMap?.querySourceFeatures('live-vehicles')?.length ?? 0) > 0, null, { timeout: 60_000 }).catch(() => {});
    }
    await page.waitForTimeout(2500);
    const facts = await page.evaluate(() => {
      const m = window.sheetsMap;
      const counts = {};
      for (const l of m.getStyle().layers) {
        const base = l.id.replace(/-\d+(\.\d+)?$/, '');
        if (!/^(rail|bus|station|letter|name|pointer|live-)/.test(base)) continue;
        let n = 0;
        try { n = m.queryRenderedFeatures({ layers: [l.id] }).length; } catch { n = -1; }
        counts[base] = (counts[base] ?? 0) + Math.max(0, n);
      }
      const names = [];
      for (const l of m.getStyle().layers) {
        if (!/^name-\d/.test(l.id)) continue;
        try { for (const f of m.queryRenderedFeatures({ layers: [l.id] })) names.push(f.properties.text); } catch {}
      }
      const letters = [];
      for (const l of m.getStyle().layers) {
        if (!/^letter-\d$/.test(l.id)) continue;
        try { for (const f of m.queryRenderedFeatures({ layers: [l.id] })) letters.push(f.properties.route); } catch {}
      }
      return { camera: { zoom: m.getZoom(), center: m.getCenter().toArray() }, counts, names: [...new Set(names)], letters: [...new Set(letters)] };
    });
    const transit = Object.entries(facts.counts).filter(([k]) => /^(rail|bus|station|letter|name)/.test(k)).reduce((n, [, v]) => n + v, 0);
    const file = `${v.id}-${theme}.png`;
    await page.screenshot({ path: new URL(file, out).pathname });
    if (!(transit > 0)) throw new Error(`${v.id} ${theme}: no transit drawn (${JSON.stringify(facts.counts)}) errors=${JSON.stringify(errors)}`);
    manifest.push({ id: v.id, theme, url, ...facts, transit, errors, file });
    console.log(`${v.id} ${theme}: z${facts.camera.zoom.toFixed(2)} transit=${transit} names=${facts.names.join('|')} letters=${facts.letters.join('')} errors=${errors.length}`);
    await context.close();
  }
}
await browser.close();
await writeFile(new URL('manifest.json', out), JSON.stringify(manifest, null, 2) + '\n');
