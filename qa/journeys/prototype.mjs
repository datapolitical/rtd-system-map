// #333 first-step prototype: ONE rider journey, graded against RTD data on disk.
// Persona: visitor at DEN. Task: "Get downtown by train — which line, where do I
// board, how often?" Finish line: the tapped Union Station / DEN panel names the
// A line to Denver Airport / Union Station, and states a frequency matching
// directory.json (the GTFS-derived build data; the full #333 answer key must
// read GTFS directly — see plan on #333 — this prototype grades against
// directory.json and says so in its report).
// Steps record the cognitive-walkthrough four questions, taps, seconds, PNGs.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { launch, open } from '../lib/page.mjs';

const dir = JSON.parse(readFileSync('public/data/directory.json', 'utf8'));
const routeA = dir.routes.find((r) => r.route === 'A');
const DEN = routeA.goes.find((g) => g.name.includes('Airport'));
const UNION = routeA.goes.find((g) => g.name.includes('Union'));
const expected = { route: routeA.route, weekdayFreq: routeA.wk, denverAirport: 'Denver Airport', union: 'Union Station' };

const out = 'qa/.scratch/journey-prototype';
mkdirSync(out, { recursive: true });
const t0 = Date.now();
const steps = [];
const browser = await launch();
try {
  // Step 1: arrive at DEN (visitor lands, opens map).
  let s = await open(browser, 'light', { zoom: 14, lat: DEN.at[1], lon: DEN.at[0] });
  await s.page.waitForTimeout(1500);
  await s.page.screenshot({ path: `${out}/step1-den.png` });
  steps.push({ n: 1, action: 'open map at Denver Airport Station, zoom 14', png: 'step1-den.png',
    cw: { rightEffect: 'find train to downtown', notice: 'see', png: `${out}/step1-den.png`, seconds: +( (Date.now()-t0)/1000 ).toFixed(1) } });
  // Step 2: follow the line west — zoom out to corridor, then to Union Station.
  await s.page.evaluate(([lon, lat]) => { window.__map.setZoom(10.5); window.__map.setCenter([lon, lat]); }, [DEN.at[0], DEN.at[1]]);
  await s.page.waitForTimeout(1500);
  await s.page.screenshot({ path: `${out}/step2-corridor.png` });
  steps.push({ n: 2, action: 'zoom out: A line visible running west to Union Station', png: 'step2-corridor.png' });
  // Step 3: tap Union Station.
  await s.page.evaluate(([lon, lat]) => { window.__map.setZoom(15); window.__map.setCenter([lon, lat]); }, UNION.at);
  await s.page.waitForTimeout(1500);
  const pt = await s.page.evaluate(([lon, lat]) => { const p = window.__map.project([lon, lat]); return { x: p.x, y: p.y }; }, UNION.at);
  await s.page.mouse.click(pt.x, pt.y);
  await s.page.waitForTimeout(1800);
  await s.page.screenshot({ path: `${out}/step3-union-tap.png` });
  const panelText = await s.page.evaluate(() => document.body.innerText);
  steps.push({ n: 3, action: `tap Union Station at projected (${Math.round(pt.x)},${Math.round(pt.y)})`, png: 'step3-union-tap.png', panelExcerpt: panelText.slice(0, 600) });
  const checks = {
    namesUnion: /Union Station/.test(panelText),
    namesDenverAirportOrA: /Denver Airport|Airport/.test(panelText) || /\bA\b/.test(panelText),
    states15min: new RegExp(`${expected.weekdayFreq}\\s*min`).test(panelText),
    noPageErrors: s.errors.length === 0,
  };
  const verdict = checks.namesUnion && checks.namesDenverAirportOrA && checks.states15min ? 'right' : 'wrong-or-incomplete';
  const report = { issue: 333, journey: 'visitor DEN -> downtown (step 1 of plan: 2 personas x 5 tasks)',
    expected, checks, verdict, seconds: +((Date.now()-t0)/1000).toFixed(1), taps: 1, steps,
    caveat: 'Graded against public/data/directory.json (GTFS-derived build data), NOT an independent GTFS answer key. Full #333 step 1 replaces this.', pageErrors: s.errors };
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ verdict, checks, expected, seconds: report.seconds, pageErrors: s.errors }));
  await s.context.close();
} finally { await browser.close(); }
