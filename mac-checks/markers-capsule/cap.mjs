// Captures of the vehicle markers (markers-capsule), light and dark, iPhone 14 size in Chromium (never WebKit), at 3x.
// REAL recorded RTD vehicles (qa/fade-review/real-snapshot.json) downtown at z15 and z16, plus Union Station and 16th St
// (crowded spots) and a rotation row (every 30 degrees; INJECTED, labelled so in the file name).
// Needs `npm run dev` on 8788 (BASE to change) from the checkout being captured.
// Usage: node mac-checks/markers-capsule/cap.mjs <outdir> <label>
import { chromium, devices } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [out = 'qa/.scratch/markers-capsule', label = 'after'] = process.argv.slice(2);
const BASE = process.env.BASE || 'http://127.0.0.1:8788';
mkdirSync(out, { recursive: true });
const snap = JSON.parse(readFileSync('qa/fade-review/real-snapshot.json', 'utf8'));
const phone = { ...devices['iPhone 14'] }; delete phone.defaultBrowserType;
// Views chosen from the recorded snapshot's densest real clusters near downtown (Union Station 9 vehicles, Civic Center 7, Colfax/16th 4).
const views = {
  'downtown-z15': [15, 39.7480, -104.9960],
  'union-z16': [16, 39.7551, -105.0025],
  'civic-z16': [16, 39.7403, -104.9875],
  '16th-z16': [16, 39.7459, -104.9931],
  'downtown-z13': [13, 39.7510, -104.9900],
  'region-z11': [11, 39.7050, -104.9800],
  'region-z12': [12, 39.7450, -105.0000],
  'region-z10': [10, 39.7400, -104.9900],
};
const ROT_STOPS = Array.from({ length: 12 }, (_, i) => i * 30);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = [];
for (const theme of ['light', 'dark']) {
  const ctx = await b.newContext({ ...phone, colorScheme: theme, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('live', 'on'); } catch {} });
  const go = async (z, la, lo) => {
    await page.goto(`${BASE}/?qa=1&theme=${theme}#${z}/${la}/${lo}`);
    await page.waitForFunction(() => window.sheetsReady && window.sheetsMap && window.sheetsMap.isStyleLoaded(), null, { timeout: 90000 });
    // The stored 'live' flag turns Live on at load; give it a few seconds before clicking (a click would turn it off again).
    await page.waitForFunction(() => document.querySelector('#live-button')?.getAttribute('aria-pressed') === 'true', null, { timeout: 8000 })
      .catch(() => page.click('#live-button'));
    // Layers are copies behind each sheet's labels (live-buses-<n>), so match by prefix.
    await page.waitForFunction(() => { const m = window.sheetsMap; return m.getSource('live-vehicles') && (m.getStyle()?.layers ?? []).some((l) => l.id.startsWith('live-buses')) && window.sheetsLive?.qa; }, null, { timeout: 90000 });
    await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded(), null, { timeout: 60000 });
  };
  const draw = (data) => page.evaluate((d) => window.sheetsLive.qa.drawSnapshot(d), data);
  // Draw, then shoot within ~2 s: the relay's own poll (~10 s) replaces what was drawn.
  for (const [k, [z, la, lo]] of Object.entries(views)) {
    await go(z, la, lo);
    const ok = await draw(snap.data);
    await page.waitForTimeout(1200);
    const inView = await page.evaluate(() => { const m = window.sheetsMap, c = m.getCanvas(), bb = m.getBounds();
      return m.querySourceFeatures('live-vehicles').filter((f) => bb.contains(f.geometry.coordinates)).length; });
    await page.screenshot({ path: `${out}/${k}-${theme}-${label}.png`, scale: 'device' });
    report.push({ theme, view: k, drawn: ok, vehiclesInView: inView, errors: [...errors] });
    console.log(theme, k, 'drawn', ok, 'in view (source, may repeat per tile)', inView);
  }
  // Rotation row (INJECTED): every 30 degrees for a bus, an express bus, a train; real route ids from the snapshot.
  await go(16, 39.7539, -105.0003);
  const rot = await page.evaluate(({ stops, features }) => {
    const m = window.sheetsMap, c = m.getCanvas(), w = c.clientWidth, h = c.clientHeight;
    const mode = (md) => features.filter((f) => f.properties.mode === md).map((f) => f.properties.route);
    const common = (arr) => [...new Set(arr)];
    const bus = common(mode('bus')), rail = common(mode('rail'));
    const pick = (want, pool) => want.find((r) => pool.includes(r)) ?? pool[0];
    const cols = [pick(['15', '0', '6'], bus), pick(['15L', '120X', '83L'], bus), pick(['120X', '16'], bus), pick(['A', 'E', 'W'], rail)].filter(Boolean);
    const out = [];
    stops.forEach((deg, i) => cols.forEach((route, j) => {
      const at = m.unproject([w * (0.16 + 0.22 * j), h * (0.1 + 0.075 * i)]);
      out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [at.lng, at.lat] }, properties: { id: `injected-${route}-${deg}`, route, mode: rail.includes(route) ? 'rail' : 'bus', bearing: deg, off: false } });
    }));
    return { type: 'FeatureCollection', features: out, cols };
  }, { stops: ROT_STOPS, features: snap.data.features });
  await draw(rot);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/rotation-INJECTED-${theme}-${label}.png`, scale: 'device' });
  report.push({ theme, view: 'rotation (INJECTED)', routes: rot.cols, errors: [...errors] });
  console.log(theme, 'rotation', rot.cols);
  // Go (best effort): the same real vehicles at Union Station with the Go mode on, so Go's markers are seen too.
  try {
    await go(16, 39.7551, -105.0025);
    await draw(snap.data);
    await page.getByText('Go', { exact: true }).first().click();
    await page.waitForTimeout(2500);
    await draw(snap.data);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/go-union-z16-${theme}-${label}.png`, scale: 'device' });
    console.log(theme, 'go captured');
  } catch (e) { console.log(theme, 'go capture failed:', e.message); report.push({ theme, view: 'go', error: e.message }); }
  await ctx.close();
}
await b.close();
writeFileSync(`${out}/report-${label}.json`, JSON.stringify(report, null, 1));
