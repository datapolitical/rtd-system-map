// Captures the base commit's Go behaviour for #1019 (run with the base source files checked out).
import { chromium } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';

const doc = JSON.parse(await readFile('qa/screen/fixtures/live-feed.json', 'utf8'));
const nowS = Math.floor(Date.now() / 1000), shift = nowS - doc.snapshot.vehicles.at;
const snapshot = { ...doc.snapshot, at: Date.now(), vehicles: { ...doc.snapshot.vehicles, at: doc.snapshot.vehicles.at + shift, list: doc.snapshot.vehicles.list.map((r) => r.map((v, i) => (i === 7 ? v + shift : v))) } };
const browser = await chromium.launch();

async function open(theme, onSocket) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.addInitScript(() => { const real = Date.now.bind(Date); window.__skewMs = 0; Date.now = () => real() + window.__skewMs; });
  await page.routeWebSocket('**/live/stream*', onSocket);
  await page.goto(`http://127.0.0.1:8792/?theme=${theme}&qa=1#14.5/39.7542/-104.9996?mode=go`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120_000 });
  await page.waitForFunction(() => window.sheetsLive?.on, null, { timeout: 60_000 });
  return { context, page };
}
const read = (page) => page.evaluate(() => { const line = document.querySelector('#go-line'); return { line: line.textContent, sr: line.classList.contains('sr'), feedAt: window.sheetsLive?.go?.feedAt?.() ?? null, now: Date.now() / 1000 }; });
const shot = async (page, file) => { await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))); await page.waitForTimeout(300); await page.screenshot({ path: file, timeout: 60_000, animations: 'disabled' }); };

for (const theme of ['light', 'dark']) {
  await mkdir(`qa/1019-feed-down/${theme}`, { recursive: true });
  {
    const { context, page } = await open(theme, (ws) => ws.close());
    await page.evaluate(() => { window.__skewMs = 15_000; });
    await page.waitForTimeout(8000);
    console.log(theme, 'never (base)', await read(page));
    await shot(page, `qa/1019-feed-down/${theme}/never-before-fix.png`);
    await context.close();
  }
  {
    let first = null, dropped = false;
    const { context, page } = await open(theme, (ws) => { if (!first && !dropped) { first = ws; ws.send(JSON.stringify(snapshot)); } else ws.close(); });
    await page.waitForFunction(() => (window.sheetsMap.getSource('live-go')?.serialize?.().data?.features?.length ?? 0) > 0, null, { timeout: 30_000 });
    await page.waitForTimeout(1500);
    dropped = true; first?.close();
    await page.evaluate(() => { window.__skewMs = 5 * 60 * 1000; });
    await page.waitForTimeout(8000);
    console.log(theme, 'cut (base)', await read(page));
    await shot(page, `qa/1019-feed-down/${theme}/cut-after-before-fix.png`);
    await context.close();
  }
}
await browser.close();
