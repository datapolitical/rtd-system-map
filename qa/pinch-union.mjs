// Frame trace of a pinch through Union Station's drawings (15 -> 16.6 -> 15), WebKit.
//
// Every animation frame is sampled (requestAnimationFrame), for the whole gesture, so a
// frame gap is a frame the phone really took to draw. Only frames while the map is
// moving count: the map renders nothing while it rests, and an idle pause between two
// eased pinches is not a frame gap (the older version of this script sampled on
// map.on('render'), which made its 500 ms pause between the pinches read as a 500 ms
// stall at the end zoom). Data events carry their sourceDataType so a gap can be read
// against what the map was doing.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const BASE = `http://127.0.0.1:${process.env.PORT ?? 8790}`;
const UNION_STATION = { lat: 39.754278, lon: -105.001775 };
const START_ZOOM = 15;
const END_ZOOM = 16.6; // the map's own highest zoom (style.js HIGHEST), so nothing is clamped
const RUNS = Number(process.env.RUNS ?? 5);
const OUT_DIR = 'qa/pinch-union';
const FELT = 50; // ms: a gap over this is a hitch a rider would feel

const phone = { ...devices['iPhone 14'], browserName: 'webkit' };
delete phone.defaultBrowserType;

// Transit layers whose drawn features prove the map actually drew the network (not bare
// ground) in a capture. Their names all start with a transit mark (style.js).
const TRANSIT = /^(rail|bus|pair|station|stop-letter|letter|group-stop|name|route)-/;

async function runTest(run) {
  const browser = await chromium.launch(phone);
  const ctx = await browser.newContext({
    ...phone,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: 'light',
    serviceWorkers: 'block',
  });
  try {
    return await trace(ctx, run);
  } finally {
    await ctx.close();
    await browser.close();
  }
}

/** One run's frame trace in an open context; the caller closes it. */
async function trace(ctx, run) {
  const page = await ctx.newPage();
  const tileLoads = [];
  await page.route('**/tiles/**', async (route) => {
    const start = performance.now();
    const response = await route.fetch();
    tileLoads.push({
      url: route.request().url(),
      duration: Math.round((performance.now() - start) * 10) / 10,
      timestamp: Math.round(performance.now()),
      status: response.status(),
    });
    route.continue();
  });

  await page.goto(`${BASE}/?theme=light#${START_ZOOM}/${UNION_STATION.lat}/${UNION_STATION.lon}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
  await page.waitForFunction(() => { const m = window.sheetsMap; return !m.isMoving() && m.areTilesLoaded(); }, null, { timeout: 120000 });
  await page.waitForTimeout(2000);

  // Sample every frame and every data event from here on.
  await page.evaluate(() => {
    const map = window.sheetsMap;
    window.__trace = { frames: [], events: [], spans: [], transit: {} };
    window.__traceOn = true;
    const active = () => { try { return window.__handoffDebug?.().active ?? null; } catch { return null; } };
    const tick = (t) => {
      if (!window.__traceOn) return;
      window.__trace.frames.push([Math.round(t * 10) / 10, Math.round(map.getZoom() * 1000) / 1000, map.isMoving() ? 1 : 0, active()]);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    map.on('data', (e) => window.__trace.events.push([Math.round(performance.now()), e.dataType, e.sourceDataType ?? null, e.sourceId ?? null, e.tile ? 1 : 0]));
  });

  await page.evaluate(async ({ endZoom }) => {
    const map = window.sheetsMap;
    const trace = window.__trace;
    await new Promise((r) => setTimeout(r, 300));
    trace.spans.push(['in-start', Math.round(performance.now())]);
    map.easeTo({ zoom: endZoom, duration: 1600, essential: true, easing: (t) => t });
    await new Promise((resolve) => { map.once('idle', resolve); setTimeout(resolve, 4000); });
    trace.spans.push(['in-end', Math.round(performance.now())]);
  }, { endZoom: END_ZOOM });

  // At the deepest zoom: count the transit features actually drawn, and keep the capture.
  await page.evaluate(() => {
    const map = window.sheetsMap;
    const layers = map.getStyle().layers
      .filter((l) => /^(rail|bus|pair|station|stop-letter|letter|group-stop|name|route)-/.test(l.id) && map.getLayer(l.id))
      .map((l) => l.id)
      .filter((id) => { try { return map.getLayoutProperty(id, 'visibility') !== 'none'; } catch { return false; } });
    let n = 0;
    try { n = map.queryRenderedFeatures({ layers }).length; } catch { n = -1; }
    window.__trace.transit.deep = n;
  });
  await page.screenshot({ path: `${OUT_DIR}/run-${run}-deep.png` });

  await page.evaluate(async ({ startZoom }) => {
    const map = window.sheetsMap;
    const trace = window.__trace;
    await new Promise((r) => setTimeout(r, 400));
    trace.spans.push(['out-start', Math.round(performance.now())]);
    map.easeTo({ zoom: startZoom, duration: 1600, essential: true, easing: (t) => t });
    await new Promise((resolve) => { map.once('idle', resolve); setTimeout(resolve, 4000); });
    trace.spans.push(['out-end', Math.round(performance.now())]);
    await new Promise((r) => setTimeout(r, 300));
    window.__traceOn = false;
  }, { startZoom: START_ZOOM });

  const result = await page.evaluate(() => window.__trace);
  result.tileLoads = tileLoads;
  return result;
}

/** Frame gaps between consecutive frames while the map moved, with what happened in each. */
function motionGaps(run) {
  const moving = run.frames.filter((f) => f[2]);
  const gaps = [];
  for (let i = 1; i < moving.length; i++) {
    const [a, b] = [moving[i - 1], moving[i]];
    // A gap that ends a gesture (the last moving frame to an idle one) is not counted:
    // both frames here are moving.
    const events = run.events.filter((e) => e[0] >= a[0] && e[0] <= b[0]);
    gaps.push({
      duration: Math.round((b[0] - a[0]) * 10) / 10,
      fromZoom: a[1],
      toZoom: b[1],
      fromActive: a[3],
      toActive: b[3],
      at: b[0],
      crosses16: (a[1] < 16 && b[1] >= 16) || (b[1] < 16 && a[1] >= 16),
      events: events.map((e) => `${e[1]}${e[2] ? ':' + e[2] : ''}${e[3] ? ':' + e[3] : ''}`),
    });
  }
  return gaps;
}

function summarise(run) {
  const gaps = motionGaps(run);
  const sorted = [...gaps].sort((a, b) => b.duration - a.duration);
  return {
    frames: run.frames.length,
    motionFrames: run.frames.filter((f) => f[2]).length,
    worst: sorted[0] ?? null,
    worstCrossing16: sorted.find((g) => g.crosses16) ?? null,
    over50: gaps.filter((g) => g.duration > FELT).length,
    over100: gaps.filter((g) => g.duration > 100).length,
    gaps: sorted.filter((g) => g.duration > FELT),
    handoffs: [...new Set(run.frames.map((f) => f[3]).filter(Boolean))],
    transit: run.transit.deep,
    tileLoads: run.tileLoads.length,
    slowestTile: [...run.tileLoads].sort((a, b) => b.duration - a.duration)[0] ?? null,
  };
}

function generateReport(runs) {
  const rows = runs.map((r) => (r.error ? { error: r.error } : summarise(r)));
  let md = `# Pinch trace at Union Station\n\n`;
  md += `**Date:** ${new Date().toISOString()}\n`;
  md += `**Place:** Union Station (${UNION_STATION.lat}, ${UNION_STATION.lon})\n`;
  md += `**Zoom:** ${START_ZOOM} \u2192 ${END_ZOOM} \u2192 ${START_ZOOM}, continuous eased pinches\n`;
  md += `**Runs:** ${runs.length} \u00b7 **Device:** iPhone 14 profile (390\u00d7844, WebKit), headless on the Mac\n\n`;
  md += `A frame is a requestAnimationFrame callback. Only gaps between two frames while the map\n`;
  md += `was moving count, so the pause between the pinches is not a stall. Transit features\n`;
  md += `drawn are counted at the deepest zoom (a capture with none would prove nothing).\n\n`;

  md += `## Summary\n\n| Run | Motion frames | Worst gap (ms) | At zoom | Worst gap crossing 16.0 | Gaps >${FELT} ms | Gaps >100 ms | Transit features |\n|---|---|---|---|---|---|---|---|\n`;
  for (const [i, r] of rows.entries()) {
    if (r.error) { md += `| ${i + 1} | error: ${r.error} | | | | | | |\n`; continue; }
    md += `| ${i + 1} | ${r.motionFrames} | ${r.worst?.duration ?? '-'} | ${r.worst ? `${r.worst.fromZoom}\u2192${r.worst.toZoom}` : '-'} | ${r.worstCrossing16?.duration ?? '-'} | ${r.over50} | ${r.over100} | ${r.transit} |\n`;
  }

  md += `\n## Every gap over ${FELT} ms\n\n| Run | Gap (ms) | Zoom | Drawing | Events in the gap |\n|---|---|---|---|---|\n`;
  for (const [i, r] of rows.entries()) {
    if (r.error) continue;
    for (const g of r.gaps) {
      const handoff = g.fromActive !== g.toActive ? `${g.fromActive}\u2192${g.toActive}` : (g.toActive ?? '-');
      const events = [...new Set(g.events)].slice(0, 6).join(', ') || 'none';
      md += `| ${i + 1} | ${g.duration} | ${g.fromZoom}\u2192${g.toZoom}${g.crosses16 ? ' (crosses 16.0)' : ''} | ${handoff} | ${events} |\n`;
    }
  }

  md += `\n## Per run\n\n`;
  for (const [i, r] of rows.entries()) {
    if (r.error) { md += `### Run ${i + 1}\n\nError: ${r.error}\n\n`; continue; }
    md += `### Run ${i + 1}\n\n`;
    md += `- drawings seen: ${r.handoffs.join(', ') || 'none'}\n`;
    md += `- gaps > ${FELT} ms: ${r.over50}, > 100 ms: ${r.over100}\n`;
    md += `- tile loads: ${r.tileLoads}${r.slowestTile ? `, slowest ${r.slowestTile.duration} ms` : ''}\n`;
    md += `- transit features drawn at ${END_ZOOM}: ${r.transit}\n\n`;
  }
  return md;
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    console.log(`Run ${i + 1}/${RUNS}...`);
    try {
      const data = await runTest(i);
      runs.push(data);
      await writeFile(`${OUT_DIR}/run-${i}.json`, JSON.stringify(data));
      const s = summarise(data);
      console.log(`  worst ${s.worst?.duration ?? '-'} ms at ${s.worst?.toZoom ?? '-'}, crossing 16.0: ${s.worstCrossing16?.duration ?? '-'} ms, gaps > ${FELT} ms: ${s.over50}, transit features: ${s.transit}`);
    } catch (error) {
      console.error(`  Run ${i + 1} failed:`, error);
      runs.push({ error: String(error) });
    }
  }
  await writeFile(`${OUT_DIR}/REPORT.md`, generateReport(runs));
  console.log(`Report written to ${OUT_DIR}/REPORT.md`);
  if (runs.some((r) => r.error)) process.exitCode = 1;
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
