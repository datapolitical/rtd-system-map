import { chromium } from '@playwright/test';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, browserName: 'chromium', colorScheme: 'light' });
for (let i=1;i<=2;i++) {
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('ERR', i, e.message));
  page.on('console', m => { if (m.type()==='error') console.log('CONSOLE', i, m.text()); });
  page.on('response', r => { if (r.status()>=400) console.log('HTTP', i, r.status(), r.url()); });
  await page.goto('http://127.0.0.1:8788/', { waitUntil: 'commit', timeout: 90000 });
  await page.waitForFunction(() => window.sheetsReady === true, null, { timeout: 30000 }).catch(e=>console.log('ready timeout', i));
  await page.waitForFunction(() => window.sheetsAll === true, null, { timeout: 30000 }).catch(e=>console.log('all timeout', i));
  await page.waitForTimeout(500);
  const info = await page.evaluate(async () => ({
    marks: Object.fromEntries(performance.getEntriesByType('mark').filter(m=>m.name.startsWith('rtd:')).map(m=>[m.name,Math.round(m.startTime)])),
    ready: window.sheetsReady, all: window.sheetsAll, controlled: !!navigator.serviceWorker?.controller,
    warmed: window.warmed ?? null,
    map: window.sheetsMap ? { zoom: window.sheetsMap.getZoom(), loaded: window.sheetsMap.loaded() } : null,
    caches: await caches.keys(),
    resources: performance.getEntriesByType('resource').map(e=>e.name.replace(location.origin,'')).filter(n=>/tiles|geojson|maplibre|main\.js/.test(n)).slice(0,30),
  }));
  console.log('INFO', i, JSON.stringify(info,null,1));
  if (i===1) await page.waitForTimeout(2500);
  await page.close();
}
await browser.close();
