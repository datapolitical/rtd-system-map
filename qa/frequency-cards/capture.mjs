// Captures route cards at 390x844 in both themes and confirms their text is what
// the built directory says (issue #1210). Run the site first (PORT=8794 npm run dev):
//
//   node qa/frequency-cards/capture.mjs [http://127.0.0.1:8794]
//
// Writes qa/frequency-cards/captures/<route>-<theme>.png and card-text.json.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { routePanel } from '../../public/js/panel/route.js';
import { freq } from '../../public/js/often.js';

const base = process.argv[2] ?? 'http://127.0.0.1:8794';
const out = 'qa/frequency-cards/captures';
mkdirSync(out, { recursive: true });
const directory = JSON.parse(readFileSync('public/data/directory.json', 'utf8'));
const ROUTES = (process.env.CAPTURE_ROUTES ?? 'A,B,0,15L,AB,225,206,139,MetroRide,LD1,HOP,FF').split(',');

const browser = await chromium.launch();
const found = {};
const text = (entry, windows) => {
  const panel = routePanel(entry, windows);
  return { title: panel.title, headline: `${panel.headline.figure}${panel.headline.when ? ` ${panel.headline.when}` : ''}`, rows: panel.rows.map((r) => `${r.label}: ${r.value}`), trips: panel.trips };
};
const readCard = (page) => page.evaluate(() => {
  const rows = [...document.querySelectorAll('#route-more .week dt')].map((dt, i) => `${dt.textContent}: ${document.querySelectorAll('#route-more .week dd')[i]?.textContent}`);
  return {
    title: document.querySelector('#card-title')?.textContent,
    line: document.querySelector('#card .line')?.textContent,
    headline: document.querySelector('#route-more .headline')?.textContent?.replace(/\s+/g, ' ').trim(),
    rows,
    trips: document.querySelector('#route-more .trips')?.textContent,
  };
});

let bad = 0;
for (const code of ROUTES) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const entry = directory.routes.find((r) => r.route === code);
  if (!entry) { console.log(`MISSING ${code}`); bad++; continue; }
  const [w, s, e, n] = entry.bbox;
  const url = `${base}/#13/${(s + n) / 2}/${(w + e) / 2}/${entry.mode}/${code}`;
  const open = async () => {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#card:not([hidden]) #card-title', { timeout: 90000 });
    await page.waitForSelector('#card .line', { timeout: 90000 });
  };
  try { await open(); } catch { await open(); }
  await page.waitForTimeout(800);
  const more = page.locator('#card button.more');
  if (await more.count()) { if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click(); await page.waitForSelector('#route-more:not([hidden])'); }
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${code}-light.png` });
  const card = await readCard(page);
  await page.click('#theme-toggle');
  await page.waitForSelector('html[data-theme="dark"]');
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/${code}-dark.png` });
  const want = text(entry, directory.windows);
  const same = card.title === want.title && card.headline === want.headline && JSON.stringify(card.rows) === JSON.stringify(want.rows) && (card.trips ?? '') === (want.trips ?? '');
  const lineOk = card.line?.includes(freq(entry));
  if (!same || !lineOk) bad++;
  console.log(`${same && lineOk ? 'OK  ' : 'DIFF'} ${code}: title "${card.title}" line "${card.line}" headline "${card.headline}"${lineOk ? '' : ` (line wants "${freq(entry)}")`}${same ? '' : `\n  card ${JSON.stringify({ headline: card.headline, rows: card.rows, trips: card.trips })}\n  data ${JSON.stringify({ headline: want.headline, rows: want.rows, trips: want.trips })}`}`);
  found[code] = { url, card, data: want, matches: same && lineOk };
  await page.close();
}
writeFileSync(`${out}/card-text.json`, `${JSON.stringify(found, null, 1)}\n`);
await browser.close();
console.log(bad ? `${bad} of ${ROUTES.length} cards did not match their data` : `all ${ROUTES.length} cards match their data`);
process.exitCode = bad ? 1 : 0;
