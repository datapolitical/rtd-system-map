#!/usr/bin/env node
// #1070 acceptance, end to end: run the job preamble on a build whose
// #poster stamp is stale, then show that npm test's opening-view test passes
// and that public/index.html is unchanged. Captures open the served map in
// both themes and assert transit drew (qa/lib/transit-guard.mjs), so the
// #1015 protection is still in place.
//
// Needs this checkout's built data (public/data + public/tiles); run
// `npm run job:prepare` first on a fresh worktree. Uses PORT (default 8788)
// and only stops the dev server it started itself.
//
//   node qa/1070-preamble/check.mjs
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';
import { assertTransitRendered } from '../lib/transit-guard.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const out = path.join(root, 'qa/1070-preamble');
const port = process.env.PORT || '8788';
const base = `http://127.0.0.1:${port}`;
const failures = [];
const notes = [];
const check = (ok, message) => { (ok ? notes : failures).push(`${ok ? 'ok' : 'FAIL'} - ${message}`); };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitReady(url, deadline = Date.now() + 90_000) {
  while (Date.now() < deadline) {
    try {
      const doc = JSON.parse(await (await fetch(url)).text());
      if (doc.archives?.length) return doc;
    } catch { /* not up yet */ }
    await sleep(500);
  }
  return null;
}

function stop(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } }, 10_000);
    child.once('exit', () => { clearTimeout(timer); resolve(); });
    try { child.kill('SIGTERM'); } catch { /* gone */ }
  });
}

const post = async (theme, archivesFetched, view, name) => {
  const phone = { ...devices['iPhone 14'], viewport: { width: 390, height: 844 } };
  delete phone.defaultBrowserType;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const context = await browser.newContext({ ...phone, colorScheme: theme, baseURL: base });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (r.url().endsWith('/tiles/archives.json')) archivesFetched.push(`${name} ${theme}`); });
    await page.addInitScript(() => localStorage.setItem('live', 'off'));
    await page.goto(`${base}/#${view}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.sheetsMap), null, { timeout: 60_000 });
    await page.waitForFunction(() => window.sheetsMap.loaded(), null, { timeout: 60_000 }).catch(() => {});
    // queryRenderedFeatures reports nothing until a frame draws (#1015).
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const transit = await assertTransitRendered(page, { label: `#1070 capture ${name} ${theme}` });
    await page.screenshot({ path: path.join(out, 'captures', `${name}-${theme}.png`) });
    check(errors.length === 0, `${name} ${theme}: no page errors${errors.length ? ` (${errors.join(' | ')})` : ''}`);
    check(transit > 0, `${name} ${theme}: transit drew (${transit} rendered features)`);
    await context.close();
  } finally { await browser.close(); }
};

await mkdir(path.join(out, 'captures'), { recursive: true });
const logFile = path.join(root, 'qa/.scratch/1070/dev.log');
await mkdir(path.dirname(logFile), { recursive: true });
let dev = null;
let log = '';
try {
  // 1. The preamble's preparation step.
  const prep = execFileSync('bash', ['scripts/job-prepare.sh'], { cwd: root, encoding: 'utf8' });
  notes.push(...prep.trim().split('\n').map((line) => `prepare: ${line}`));

  // 2. The preamble's dev server (the shadow-copy path under test).
  dev = spawn(process.execPath, ['scripts/dev.mjs'], {
    cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: port, LIVE_PORT: process.env.LIVE_PORT || '8789' },
  });
  dev.stdout.on('data', (d) => { log += d; });
  dev.stderr.on('data', (d) => { log += d; });
  const manifest = await waitReady(`${base}/tiles/archives.json`);
  check(Boolean(manifest), 'dev server serves /tiles/archives.json with archives');

  if (manifest) {
    // 3. The served page has no stale stamp, but still has its view.
    const html = await (await fetch(`${base}/`)).text();
    const tag = /<div id="poster"[^>]*>/.exec(html)?.[0] ?? '';
    check(/data-view=/.test(tag), 'served #poster keeps data-view');
    check(!/data-archives|data-ranges|data-early/.test(tag), 'served #poster carries no stale stamp');

    // 4. Captures still use this build's archives and draw transit.
    const archivesFetched = [];
    // The opening view public/index.html asks for, then Union Station at z13.
    for (const [name, view] of [['opening', '10.25/39.74593199/-105.00177700'], ['union', '13/39.75283/-104.99969']]) {
      await post('light', archivesFetched, view, name);
      await post('dark', archivesFetched, view, name);
    }
    check(archivesFetched.length >= 4, `every capture read this build's archives.json (${archivesFetched.join(', ')})`);
  }
} finally {
  if (dev) await stop(dev);
  await writeFile(logFile, log);
}

// 5. The tracked page is unchanged, and the test that failed in jobs 2437,
//    2444 and 2448 passes.
let status = '';
try { status = execFileSync('git', ['status', '--porcelain', '--', 'public/index.html'], { cwd: root, encoding: 'utf8' }).trim(); } catch (e) { status = String(e); }
check(status === '', `git status shows public/index.html unchanged${status ? ` (${status})` : ''}`);
let pages = '';
try { pages = execFileSync(process.execPath, ['--test', 'test/pages.test.mjs'], { cwd: root, encoding: 'utf8' }); } catch (e) { pages = `${e.stdout ?? ''}${e.stderr ?? ''}`; }
const counts = pages.match(/# (?:tests|pass|fail) \d+/g)?.join(', ') ?? pages.slice(-500);
check(/\n# fail 0/.test(`\n${pages}`), `test/pages.test.mjs passes (${counts})`);

console.log([...notes, ...failures].join('\n'));
process.exitCode = failures.length ? 1 : 0;
