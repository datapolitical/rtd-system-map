// Interleaved A/B for issue #588: per pair, two fresh contexts (first visit to
// install the worker, then a measured return visit), one with repaint
// coalescing held, one without, order alternating per pair. Paired differences
// resist the runner's CPU drift. Light theme only by default.
//   node qa/588-load/ab.mjs [--pairs 4] [--themes light,dark] [--out FILE]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { chromiumArgs } from '../perf/browser-args.mjs';
import { port as envPort } from '../../scripts/lib/ports.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const PAIRS = Number(arg('pairs', 4));
const THEMES = arg('themes', 'light').split(',');
const OUT = path.resolve(arg('out', path.join(HERE, 'ab.json')));
const CPU = Number(arg('cpu', 4));
const PORT = envPort('PORT', 8788);
const BASE = `http://127.0.0.1:${PORT}`;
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

async function measuredVisit(themeName, hold) {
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
  if (hold) await page.addInitScript(() => { try { localStorage.setItem('hold588', '1'); } catch {} });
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
  const win = (marks.load ?? 0) - (marks['map-made'] ?? 0);
  const inWin = data.long.filter((t) => t.s >= marks['map-made'] && t.s < marks.load);
  const all = data.long.filter((t) => t.s < marks.load);
  const out = {
    windowMs: win, loadMs: marks.load, tbtWindow: Math.round(tbt(inWin)), tbtTotal: Math.round(tbt(all)),
    rendersInWin: data.dbg ? data.dbg.renders.filter((t) => t >= marks['map-made'] && t <= marks.load).length : null,
    renderTotal: data.dbg ? Math.round(data.dbg.renderTotal) : null,
  };
  await ctx.close();
  return out;
}

for (const themeName of THEMES) {
  for (let p = 1; p <= PAIRS; p++) {
    const holdFirst = p % 2 === 1;
    const a = await measuredVisit(themeName, holdFirst);
    const b = await measuredVisit(themeName, !holdFirst);
    const hold = holdFirst ? a : b, base = holdFirst ? b : a;
    const rec = { theme: themeName, pair: p, holdFirst, base, hold, dWindow: hold.windowMs - base.windowMs, dTbtW: hold.tbtWindow - base.tbtWindow, dTbtT: hold.tbtTotal - base.tbtTotal };
    results.pairs.push(rec);
    console.log(JSON.stringify(rec));
  }
}
for (const themeName of THEMES) {
  const rs = results.pairs.filter((r) => r.theme === themeName);
  results[themeName] = {
    baseWindow: median(rs.map((r) => r.base.windowMs)), holdWindow: median(rs.map((r) => r.hold.windowMs)),
    dWindowMedian: median(rs.map((r) => r.dWindow)), dTbtWMedian: median(rs.map((r) => r.dTbtW)), dTbtTMedian: median(rs.map((r) => r.dTbtT)),
    baseTbtW: median(rs.map((r) => r.base.tbtWindow)), holdTbtW: median(rs.map((r) => r.hold.tbtWindow)),
    baseTbtT: median(rs.map((r) => r.base.tbtTotal)), holdTbtT: median(rs.map((r) => r.hold.tbtTotal)),
  };
}
fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
console.log('SUMMARY', JSON.stringify(results.light ?? results[THEMES[0]]));
await browser.close(); server.kill();
