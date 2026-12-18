// Proof for the shared capture guards (qa/lib/transit-guard.mjs,
// scripts/lib/page-stamp.mjs): the transit gate passes on a normal page and
// fails loudly when transit is blocked, and a stale #poster stamp fails while a
// fresh one passes.
//
//   node qa/capture-guard-proof.mjs
//
// Needs a built public/ (public/data, public/tiles) and Chromium; run it as a
// queue job, never on mini.
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { prepareStamp, stampMismatch } from '../scripts/lib/page-stamp.mjs';
import { assertTransitRendered } from './lib/transit-guard.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = `${ROOT}public`;
const PORT = Number(process.env.GUARD_PROOF_PORT || process.env.PORT || 8797);
const BASE = `http://127.0.0.1:${PORT}`;
const UNION = '#13/39.75291/-105.00006';

const server = spawn(process.execPath, ['qa/perf/serve-range.mjs', 'public', String(PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, bad) => {
  const t = setTimeout(() => bad(new Error('serve-range did not start')), 15000);
  server.stdout.on('data', (d) => { if (/serve-range/.test(String(d))) { clearTimeout(t); ok(); } });
  server.on('exit', (code) => bad(new Error(`serve-range exited ${code}`)));
});

const browser = await chromium.launch();
let failed = false;
try {
  // No service worker: it could answer tile reads from its own cache and hide a blocked archive.
  const context = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const page = await context.newPage();
  const settle = async () => {
    await page.waitForFunction(() => window.sheetsMap && window.sheetsMap.loaded(), null, { timeout: 120000 });
    await page.waitForFunction(() => {
      const m = window.sheetsMap;
      return m && !m.isMoving() && m.isStyleLoaded() && m.areTilesLoaded();
    }, null, { timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(1500);
  };

  // Green: a normal page draws transit.
  await page.goto(`${BASE}/${UNION}`, { waitUntil: 'domcontentloaded' });
  await settle();
  const n = await assertTransitRendered(page, { label: 'normal z13 Union' });
  console.log(`PASS normal: ${n} rendered transit features at z13 Union`);

  // Red: the same page with every transit archive blocked still draws ground and
  // controls, and the guard must refuse it.
  const blockedContext = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const blocked = await blockedContext.newPage();
  await blocked.route('**/tiles/*.pmtiles', (route) => {
    const file = new URL(route.request().url()).pathname.split('/').pop();
    return file.startsWith('ground-') ? route.continue() : route.abort();
  });
  await blocked.goto(`${BASE}/${UNION}`, { waitUntil: 'domcontentloaded' });
  await blocked.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 120000 });
  await blocked.waitForTimeout(4000);
  await assert.rejects(assertTransitRendered(blocked, { label: 'transit blocked' }), /no transit drew/);
  console.log('PASS blocked: the guard refused a page with transit blocked');

  // Stamp: the checked-in page may or may not match this build; both outcomes
  // are valid on a real checkout, but a stale stamp must fail and a fresh pass.
  const html = await readFile(`${PUBLIC}/index.html`, 'utf8');
  const { archives } = JSON.parse(await readFile(`${PUBLIC}/tiles/archives.json`, 'utf8'));
  const fresh = html.replace(/<div id="poster"[^>]*>/, (tag) => tag
    .replace(/\s(?:data-archives|data-ranges|data-early)="[^"]*"/g, '')
    .replace(/>$/, ` data-archives="${JSON.stringify(archives).replaceAll('"', '&quot;')}">`));
  assert.equal(stampMismatch(fresh, archives), null, 'a fresh stamp passes');
  prepareStamp(fresh, archives, { mode: 'fail' });
  const stale = fresh.replace(archives[0].file, 'gone-' + archives[0].file);
  assert.match(stampMismatch(stale, archives), /not on disk/);
  assert.throws(() => prepareStamp(stale, archives, { mode: 'fail' }), /stale tile stamp/);
  const stripped = prepareStamp(stale, archives);
  assert.equal(stripped.stale, true);
  const posterTag = /<div id="poster"[^>]*>/.exec(stripped.html)[0];
  assert.ok(!/data-archives|data-ranges|data-early/.test(posterTag), 'the stamp is gone from #poster (the page may still mention these names in comments)');
  console.log(`PASS stamp: stale fails loudly, fresh passes (checked-in page is ${stampMismatch(html, archives) ? 'stale' : 'fresh'})`);
} catch (err) {
  failed = true;
  console.error('FAIL', err.message);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
