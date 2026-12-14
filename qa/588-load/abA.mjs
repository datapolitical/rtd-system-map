// Paired A/B for the data-early fix (#588): per pair, two fresh contexts, one
// with data-early sheet-1 at z9 (committed), one at z10 (poster.mjs today).
// The attribute is rewritten before each arm's first visit (each context's
// worker saves its own page copy), order alternating. Restores the file after.
//   node qa/588-load/abA.mjs [--pairs 4] [--themes light] [--out FILE]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { port as envPort } from '../../scripts/lib/ports.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const PAGE = path.join(ROOT, 'public/index.html');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const PAIRS = Number(arg('pairs', 4));
const THEMES = arg('themes', 'light').split(',');
const OUT = path.resolve(arg('out', path.join(HERE, 'abA.json')));
const CPU = Number(arg('cpu', 4));
const PORT = envPort('PORT', 8788);
const BASE = `http://127.0.0.1:${PORT}`;
const original = fs.readFileSync(PAGE, 'utf8');
const setEarly = (z) => {
  const html = original.replace(/sheet-1&quot;:\d+/, `sheet-1&quot;:${z}`);
  fs.writeFileSync(PAGE, html);
};
const server = spawn(process.execPath, [path.join(ROOT, 'qa/perf/serve.mjs'), path.join(ROOT, 'public'), String(PORT)], { stdio: 'inherit' });
for (let i = 0; i < 50; i++) { try { if ((await fetch(`${BASE}/`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
const median = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const tbt = (tasks) => tasks.reduce((s, t) => s + Math.max(0, t.d - 50), 0);
const browser = await chromium.launch({ args: chromiumArgs() });
const results = { when: new Date().toISOString(), pairs: [] };
const OBSERVER = () => {
  const q = window.__q588 = { long: [] };
  new PerformanceObserver((l) => l.getEntries().forEach((e) => q.long.push({ s: Math.round(e.startTime), d: Math.round(e.duration) }))).observe({ type: 'longtask', buffered: true });
};

async function measuredVisit(themeName, earlyZ) {
  setEarly(earlyZ);
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, browserName: 'chromium',
    colorScheme: themeName === 'dark' ? 'dark' : 'light',
  });
  const first = await ctx.newPage();
  await first.goto(BASE + '/', { waitUntil: 'commit', timeout: 90000 });
  await first.waitForFunction(() => window.sheetsReady === true, null, { timeout: 90000, polling: 50 });
  await first.waitForFunction(() => window.sheetsAll === true, null, { timeout: 90000, polling: 50 }).catch(() => {});
  await first.waitForTimeout(3000);
  await first.close();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.addInitScript(OBSERVER);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await page.goto(BASE + '/', { waitUntil: 'commit', timeout: 90000 });
  await page.waitForFunction(() => performance.getEntriesByName('rtd:load')[0], null, { timeout: 90000, polling: 25 });
  const data = await page.evaluate(() => ({
    marks: Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), Math.round(m.startTime)])),
    long: window.__q588?.long ?? [],
    dbg: window.__dbg588 ?? null,
  }));
  const { marks } = data;
  const inWin = data.long.filter((t) => t.s >= marks['map-made'] && t.s < marks.load);
  const all = data.long.filter((t) => t.s < marks.load);
  const out = {
    windowMs: (marks.load ?? 0) - (marks['map-made'] ?? 0), loadMs: marks.load,
    tbtWindow: Math.round(tbt(inWin)), tbtTotal: Math.round(tbt(all)),
    rendersInWin: data.dbg ? data.dbg.renders.filter((t) => t >= marks['map-made'] && t <= marks.load).length : null,
  };
  await ctx.close();
  return out;
}

try {
  for (const themeName of THEMES) {
    for (let p = 1; p <= PAIRS; p++) {
      const z10First = p % 2 === 1;
      const a = await measuredVisit(themeName, z10First ? 10 : 9);
      const b = await measuredVisit(themeName, z10First ? 9 : 10);
      const z10 = z10First ? a : b, z9 = z10First ? b : a;
      const rec = { theme: themeName, pair: p, z10First, z9, z10, dWindow: z10.windowMs - z9.windowMs, dTbtW: z10.tbtWindow - z9.tbtWindow, dTbtT: z10.tbtTotal - z9.tbtTotal };
      results.pairs.push(rec);
      console.log(JSON.stringify(rec));
    }
  }
} finally {
  fs.writeFileSync(PAGE, original);
  await browser.close(); server.kill();
}
for (const themeName of THEMES) {
  const rs = results.pairs.filter((r) => r.theme === themeName);
  results[themeName] = {
    z9Window: median(rs.map((r) => r.z9.windowMs)), z10Window: median(rs.map((r) => r.z10.windowMs)),
    dWindowMedian: median(rs.map((r) => r.dWindow)), dTbtWMedian: median(rs.map((r) => r.dTbtW)), dTbtTMedian: median(rs.map((r) => r.dTbtT)),
    z9TbtW: median(rs.map((r) => r.z9.tbtWindow)), z10TbtW: median(rs.map((r) => r.z10.tbtWindow)),
    z9TbtT: median(rs.map((r) => r.z9.tbtTotal)), z10TbtT: median(rs.map((r) => r.z10.tbtTotal)),
  };
}
fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
console.log('SUMMARY', JSON.stringify(results[THEMES[0]]));
