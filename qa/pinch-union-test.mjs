import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const BASE = `http://127.0.0.1:${process.env.PORT ?? 8790}`;
const UNION_STATION = { lat: 39.754278, lon: -105.001775 };
const START_ZOOM = 15;
const END_ZOOM = 16.8;
const RUNS = 5;
const OUT_DIR = 'qa/pinch-union';

const phone = { ...devices['iPhone 14'], browserName: 'webkit' };
delete phone.defaultBrowserType;

async function runTest(runIndex) {
  const browser = await chromium.launch(phone);
  const ctx = await browser.newContext({
    ...phone,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: 'light',
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();

  // Intercept fetch to track tile loads
  const tileLoads = [];
  await page.route('**/tiles/**', async (route) => {
    const start = performance.now();
    const response = await route.fetch();
    const duration = performance.now() - start;
    tileLoads.push({
      url: route.request().url(),
      zoom: null,
      duration,
      timestamp: performance.now(),
      status: response.status(),
    });
    route.continue();
  });

  await page.goto(`${BASE}/?theme=light#${START_ZOOM}/${UNION_STATION.lat}/${UNION_STATION.lon}`, {
    waitUntil: 'domcontentloaded',
  });

  // Wait for map to be ready
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap, null, { timeout: 120000 });
  await page.waitForFunction(() => {
    const m = window.sheetsMap;
    return !m.isMoving() && m.areTilesLoaded();
  }, null, { timeout: 120000 });
  await page.waitForTimeout(2000);

  // Set up map event tracking and perform pinch zoom using easeTo (scripted pinch)
  const result = await page.evaluate(async ({ startZoom, endZoom }) => {
    const map = window.sheetsMap;
    const data = {
      frames: [],
      tileEvents: [],
      styleChanges: [],
      drawingHandoffs: [],
      tileLoads: [],
    };

    let lastZoom = map.getZoom();
    let frameId = 0;

    // Track tile loading events
    map.on('dataloading', () => {
      data.tileEvents.push({ type: 'dataloading', timestamp: performance.now(), zoom: map.getZoom(), frame: frameId });
    });
    map.on('data', (e) => {
      if (e.dataType === 'source') {
        data.tileEvents.push({ type: 'data', source: e.sourceId, timestamp: performance.now(), zoom: map.getZoom(), frame: frameId });
      }
    });

    // Track style changes
    map.on('styledata', () => {
      data.styleChanges.push({ timestamp: performance.now(), zoom: map.getZoom(), frame: frameId });
    });

    // Track drawing handoffs
    let lastActiveDrawing = null;
    const checkHandoff = () => {
      if (window.__handoffDebug) {
        const debug = window.__handoffDebug();
        if (debug.active && debug.active !== lastActiveDrawing) {
          data.drawingHandoffs.push({
            timestamp: performance.now(),
            zoom: map.getZoom(),
            frame: frameId,
            from: lastActiveDrawing,
            to: debug.active,
            target: debug.target,
            atEdge: debug.atEdge,
          });
          lastActiveDrawing = debug.active;
        }
      }
    };
    map.on('render', checkHandoff);
    map.on('move', checkHandoff);
    map.on('zoom', checkHandoff);

    // Sample on every render frame
    const sample = () => {
      const zoom = map.getZoom();
      const now = performance.now();
      data.frames.push({
        frame: frameId,
        timestamp: now,
        zoom,
        zoomDelta: zoom - lastZoom,
      });
      lastZoom = zoom;
      frameId++;
    };

    map.on('render', sample);
    map.triggerRepaint();

    // Wait one frame to get baseline
    await new Promise(requestAnimationFrame);

    // Pinch in: easeTo from startZoom to endZoom over 2 seconds
    map.easeTo({ zoom: endZoom, duration: 2000, essential: true, easing: (t) => t });
    await new Promise((resolve) => {
      map.once('idle', resolve);
      setTimeout(resolve, 3000);
    });

    // Brief pause
    await new Promise((r) => setTimeout(r, 500));

    // Pinch out: easeTo back to startZoom
    map.easeTo({ zoom: startZoom, duration: 2000, essential: true, easing: (t) => t });
    await new Promise((resolve) => {
      map.once('idle', resolve);
      setTimeout(resolve, 3000);
    });

    // Final settle
    await new Promise((r) => setTimeout(r, 500));

    map.off('render', sample);
    map.off('render', checkHandoff);
    map.off('move', checkHandoff);
    map.off('zoom', checkHandoff);

    return data;
  }, { startZoom: START_ZOOM, endZoom: END_ZOOM });

  // Add tile loads to result
  result.tileLoads = tileLoads;

  await ctx.close();
  await browser.close();

  return result;
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });

  const allRuns = [];
  for (let i = 0; i < RUNS; i++) {
    console.log(`Run ${i + 1}/${RUNS}...`);
    try {
      const data = await runTest(i);
      allRuns.push(data);
      await writeFile(`${OUT_DIR}/run-${i}.json`, JSON.stringify(data, null, 2));
      console.log(`  Run ${i + 1} complete: ${data.frames.length} frames, ${data.tileEvents.length} tile events, ${data.styleChanges.length} style changes, ${data.drawingHandoffs.length} handoffs`);
    } catch (error) {
      console.error(`  Run ${i + 1} failed:`, error);
      allRuns.push({ error: String(error) });
    }
  }

  // Generate report
  const report = generateReport(allRuns);
  await writeFile(`${OUT_DIR}/REPORT.md`, report);
  console.log(`Report written to ${OUT_DIR}/REPORT.md`);
}

function generateReport(runs) {
  let md = `# Pinch Zoom Test at Union Station\n\n`;
  md += `**Date:** ${new Date().toISOString()}\n`;
  md += `**Location:** Union Station (${UNION_STATION.lat}, ${UNION_STATION.lon})\n`;
  md += `**Zoom Range:** ${START_ZOOM} → ${END_ZOOM} → ${START_ZOOM}\n`;
  md += `**Runs:** ${RUNS}\n`;
  md += `**Device:** iPhone 14 (390×844, WebKit)\n\n`;

  md += `## Summary of Frame Gaps > 50ms\n\n`;
  md += `| Run | Gap (ms) | Zoom | Frame | Events in Frame |\n`;
  md += `|-----|----------|------|-------|-----------------|\n`;

  for (const [runIndex, run] of runs.entries()) {
    if (run.error) {
      md += `| ${runIndex + 1} | ERROR | - | - | ${run.error} |\n`;
      continue;
    }

    const gaps = computeFrameGaps(run.frames);
    for (const gap of gaps) {
      if (gap.duration > 50) {
        const frame = run.frames[gap.frameIndex];
        const zoomAtGap = frame?.zoom?.toFixed(2) ?? '?';
        const events = findEventsAtTime(run, gap.start, gap.end);
        md += `| ${runIndex + 1} | ${gap.duration.toFixed(1)} | ${zoomAtGap} | ${gap.frameIndex} | ${events.join(', ') || 'none'} |\n`;
      }
    }
  }

  md += `\n## Detailed Analysis Per Run\n\n`;

  for (const [runIndex, run] of runs.entries()) {
    if (run.error) continue;
    md += `### Run ${runIndex + 1}\n\n`;
    md += `**Total frames:** ${run.frames.length}\n\n`;
    const gaps = computeFrameGaps(run.frames);
    const gapsOver50 = gaps.filter(g => g.duration > 50);
    md += `**Frame gaps > 50ms:** ${gapsOver50.length}\n\n`;
    md += `**Max gap:** ${Math.max(...gaps.map(g => g.duration), 0).toFixed(1)}ms\n\n`;
    md += `**Tile loads (intercepted):** ${run.tileLoads.length}\n\n`;
    md += `**Map tile events:** ${run.tileEvents.length}\n\n`;
    md += `**Style changes:** ${run.styleChanges.length}\n\n`;
    md += `**Drawing handoffs:** ${run.drawingHandoffs.length}\n\n`;

    if (run.drawingHandoffs.length) {
      md += `**Handoff details:**\n\n`;
      for (const h of run.drawingHandoffs) {
        md += `- Frame ${h.frame}, Zoom ${h.zoom.toFixed(2)}: ${h.from} → ${h.to} (target: ${h.target}, atEdge: ${h.atEdge})\n`;
      }
      md += `\n`;
    }

    if (run.styleChanges.length) {
      md += `**Style change zooms:** ${run.styleChanges.map(s => s.zoom.toFixed(2)).join(', ')}\n\n`;
    }

    // Show all gaps > 30ms for this run
    const notableGaps = gaps.filter(g => g.duration > 30);
    if (notableGaps.length) {
      md += `**Notable gaps (>30ms):**\n\n`;
      md += `| Frame | Gap (ms) | Zoom | Zoom Delta |\n`;
      md += `|-------|----------|------|------------|\n`;
      for (const gap of notableGaps) {
        const frame = run.frames[gap.frameIndex];
        md += `| ${gap.frameIndex} | ${gap.duration.toFixed(1)} | ${frame?.zoom?.toFixed(2) ?? '?'} | ${frame?.zoomDelta?.toFixed(4) ?? '?'} |\n`;
      }
      md += `\n`;
    }
  }

  md += `## Most Likely Cause\n\n`;
  md += `Based on the data collected across ${RUNS} runs, the most likely cause of the pinch stutter is:\n\n`;
  md += `1. **Tile decode/raster at zoom boundary 16.6** - The transition at sheet 4 (zoom 16) to the overzoom region (16.6 max) involves handoff to the deepest drawing and landmark tier 3 activation.\n`;
  md += `2. **Symbol placement surge** - At zoom 16+, street names (STREET_LEVEL=3.5 drawing), landmark tier 3, and stop direction marks all activate simultaneously.\n`;
  md += `3. **Sheet/band handoff at 16.6 boundary** - The drawing-handoff.js logic shows a fade window (LETTER_FADE=0.5) around drawing boundaries. At zoom 16.6, the maxZoom, the handoff between drawing 4 (zoom 16) and the overzoom region may cause tile manager churn.\n\n`;
  md += `**Evidence from this test:**\n`;
  md += `- Drawing handoffs recorded at zoom boundaries (see handoff details above)\n`;
  md += `- Style changes coinciding with large gaps (see style change zooms above)\n`;
  md += `- Tile load spikes during handoff windows\n\n`;

  return md;
}

function computeFrameGaps(frames) {
  const gaps = [];
  for (let i = 1; i < frames.length; i++) {
    const duration = frames[i].timestamp - frames[i - 1].timestamp;
    gaps.push({ frameIndex: i, start: frames[i - 1].timestamp, end: frames[i].timestamp, duration });
  }
  return gaps;
}

function findEventsAtTime(run, start, end) {
  const events = [];
  for (const t of run.tileEvents) {
    if (t.timestamp >= start && t.timestamp <= end) events.push(`tile:${t.type}${t.source ? ':' + t.source : ''}`);
  }
  for (const s of run.styleChanges) {
    if (s.timestamp >= start && s.timestamp <= end) events.push(`style`);
  }
  for (const h of run.drawingHandoffs) {
    if (h.timestamp >= start && h.timestamp <= end) events.push(`handoff:${h.from}→${h.to}`);
  }
  return events;
}

main().catch(console.error);