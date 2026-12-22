// #1131 functional checks after the deferrals: load details still record the
// first load (ready = the rtd:load mark), the details sheet opens, and the
// failure path still shows a message when startup.js cannot be fetched.
import { chromium } from 'playwright';
import { chromiumArgs } from '../perf/browser-args.mjs';

const URL_ = process.argv[2] ?? 'http://127.0.0.1:8788/';
const browser = await chromium.launch({ args: chromiumArgs() });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });

await page.goto(URL_, { waitUntil: 'commit' });
await page.waitForFunction(() => window.sheetsReady, null, { timeout: 60000 });
const mark = await page.evaluate(() => performance.getEntriesByName('rtd:load')[0]?.startTime ?? null);
await page.waitForFunction(() => document.getElementById('credit-details'), null, { timeout: 20000 });
await page.waitForTimeout(3500); // let loadlog record at idle
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('rtd-load-runs') ?? '[]')[0] ?? null);
console.log('rtd:load mark', Math.round(mark), 'ms; saved run ready', saved?.ready, 'ms; saved idle', saved?.stages?.idle ?? null);
if (!saved) problems.push('no load run saved');
else if (Math.abs(saved.ready - mark) > 50) problems.push(`saved ready ${saved.ready} is not the rtd:load mark ${Math.round(mark)}`);

await page.click('#credit-details');
const text = await page.locator('#load-details pre').textContent();
console.log('details sheet:', text.split('\n').slice(0, 3).join(' | '));
if (!/Map ready:/.test(text)) problems.push('details sheet has no Map ready line');
await page.keyboard.press('Escape');

// The failure path with startup.js available.
const page2 = await ctx.newPage();
await page2.route('**/js/sheets/first.js', (r) => r.abort());
await page2.goto(URL_, { waitUntil: 'commit' });
await page2.waitForFunction(() => document.getElementById('loading')?.textContent !== 'Loading…', null, { timeout: 30000 }).catch(() => {});
const shown = await page2.locator('#loading').textContent();
console.log('failure with startup.js:', JSON.stringify(shown.slice(0, 80)));
if (!/Reload the page|WebGL|too old/.test(shown)) problems.push('failure path showed no message');
await page2.close();

// The failure path where startup.js itself cannot be fetched (offline).
const page3 = await ctx.newPage();
for (const p of ['**/js/sheets/first.js', '**/js/sheets/startup.js', '**/js/lang.js']) await page3.route(p, (r) => r.abort());
await page3.goto(URL_, { waitUntil: 'commit' });
await page3.waitForFunction(() => document.getElementById('loading')?.textContent !== 'Loading…', null, { timeout: 30000 }).catch(() => {});
const fallback = await page3.locator('#loading').textContent();
console.log('failure without startup.js:', JSON.stringify(fallback));
if (!/Reload the page/.test(fallback)) problems.push('offline failure path showed no fallback');
await page3.close();

console.log(problems.length ? `PROBLEMS:\n${problems.join('\n')}` : 'OK: no problems');
await browser.close();
