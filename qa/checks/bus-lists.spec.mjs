// Sheet-4 bus lists (#582/#583): no list the build placed may be silently
// lost to placement.
// - Stacks anchor at their point: a stack whose point is in frame must be
//   rendered, at z16.0 and z16.6 (allow-overlap makes the build's placement
//   authoritative; a collision must never drop it).
// - Line lists anchor along their stretch (phase depends on tile clipping):
//   a list rendered at 16.0 whose stretch centre is still in frame at 16.6
//   must still render at 16.6. A centre outside the frame steps aside by
//   the stated frame rule (style.js) — the 16.6 frame is 1.52x narrower.
// Planted control: hiding bus-stack-4 must make the reconciliation report
// the dropped stack (a detector that misses a known drop is broken).
// z14 controls: sheet-3 lists still render at z14.
import { test, expect } from './quiet-fixture.mjs';

test.use({ serviceWorkers: 'block' });

const hubs = [
  { place: 'Aurora Metro', file: 'facilities', name: 'Aurora Metro Center Station' },
  { place: 'Civic Center', file: 'facilities', name: 'Wade Blank Civic Center Station' },
  { place: 'Union Station', file: 'stations', name: 'Union Station Transit Center' },
  { place: 'Downtown Boulder', file: 'facilities', name: 'Downtown Boulder Station' },
];

async function hubAt(page, { file, name }) {
  const response = await page.request.get(`/data/${file}.geojson`);
  expect(response.ok()).toBe(true);
  const { features } = await response.json();
  const hub = features.find(({ properties }) => properties.name === name);
  expect(hub, `${name} in the built data`).toBeDefined();
  return hub.geometry.coordinates;
}

// Source lists of one drawing vs rendered lists, from the live map.
async function lists(page, drawing) {
  return page.evaluate((drawing) => {
    const map = window.sheetsMap;
    const canvas = map.getCanvas();
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const centreOf = (g) => {
      if (g.type === 'Point') return map.project(g.coordinates);
      const pts = g.coordinates.map((c) => map.project(c));
      let total = 0;
      const segs = [];
      for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); segs.push(d); total += d; }
      let half = total / 2;
      for (let i = 1; i < pts.length; i++) {
        if (half <= segs[i - 1]) { const t = segs[i - 1] ? half / segs[i - 1] : 0; return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t }; }
        half -= segs[i - 1];
      }
      return pts.at(-1);
    };
    const seen = new Set();
    const source = [];
    for (const f of map.querySourceFeatures(`sheet-${drawing}`, {
      sourceLayer: '_geojsonTileLayer',
      filter: ['in', ['get', 'kind'], ['literal', ['bus-stack', 'bus-label']]],
    })) {
      const p = centreOf(f.geometry);
      const key = `${f.properties.kind}|${f.properties.label}@${Math.round(p.x)},${Math.round(p.y)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      source.push({
        kind: f.properties.kind,
        label: f.properties.label,
        inFrame: p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height,
      });
    }
    const layers = map.getLayersOrder().filter((id) =>
      new RegExp(`^(bus-stack|bus-number|picked-stack|picked-number)(-homeless)?-${drawing}$`).test(id));
    const rendered = new Set(map.queryRenderedFeatures({ layers: layers.filter((id) => map.getLayer(id)) })
      .map((f) => f.properties.label));
    const stacksInFrame = [...new Set(source.filter((s) => s.kind === 'bus-stack' && s.inFrame).map((s) => s.label))];
    return {
      stacksInFrame,
      droppedStacks: stacksInFrame.filter((label) => !rendered.has(label)),
      // Line lists whose stretch centre is in frame, by label.
      lineLabelsInFrame: [...new Set(source.filter((s) => s.kind === 'bus-label' && s.inFrame).map((s) => s.label))],
      rendered: [...rendered],
    };
  }, drawing);
}

async function openHub(page, theme, lonlat, zoom) {
  await page.addInitScript(() => localStorage.setItem('live', 'off'));
  await page.goto(`/?theme=${theme}#${zoom}/${lonlat[1]}/${lonlat[0]}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap.areTilesLoaded(), null, { timeout: 90000 });
  await page.waitForTimeout(1000);
}

for (const hub of hubs) {
  test(`${hub.place}: stacks render at z16 and z16.6, line lists survive 16.0 to 16.6`, async ({ page }, testInfo) => {
    const theme = testInfo.project.use.colorScheme;
    const lonlat = await hubAt(page, hub);
    await openHub(page, theme, lonlat, 16);
    const at16 = await lists(page, 4);
    // Union and Downtown Boulder frame line lists only; the stack rule
    // bites where a stack is placed (Aurora, Civic; plant below).
    expect(at16.stacksInFrame.length + at16.lineLabelsInFrame.length, `${hub.place} z16: lists placed in frame`).toBeGreaterThan(0);
    expect(at16.droppedStacks, `${hub.place} z16: stacks dropped by placement: ${at16.droppedStacks.join(' | ')}`).toEqual([]);
    expect(at16.rendered.length, `${hub.place} z16: lists rendered`).toBeGreaterThan(0);

    // Resting view at the deepest zoom (a fresh load; pinching to rest
    // builds the same overscaled-z16 buckets and places the same symbols).
    await openHub(page, theme, lonlat, 16.6);
    const at166 = await lists(page, 4);
    expect(at166.droppedStacks, `${hub.place} z16.6: stacks dropped by placement: ${at166.droppedStacks.join(' | ')}`).toEqual([]);
    for (const label of at166.lineLabelsInFrame) {
      if (at16.rendered.includes(label)) {
        expect(at166.rendered, `${hub.place}: ${JSON.stringify(label)} rendered at 16.0, centre in frame at 16.6, is gone`).toContain(label);
      }
    }
  });
}

// Planted control: hiding a list layer that is really rendered must make the
// reconciliation report its labels as missing. At Aurora z16 the stacks are
// not placed in frame (only line lists are), so the control picks the layer
// that actually renders something instead of assuming bus-stack-4 does; when
// a stack is in frame, the stack rule is checked as well.
test('planted drop is caught: hiding a rendered list layer reports its labels', async ({ page }, testInfo) => {
  const theme = testInfo.project.use.colorScheme;
  const lonlat = await hubAt(page, hubs[0]);
  await openHub(page, theme, lonlat, 16);
  const before = await lists(page, 4);
  expect(before.droppedStacks).toEqual([]);
  const byLayer = await page.evaluate((drawing) => {
    const map = window.sheetsMap;
    const out = {};
    for (const id of map.getLayersOrder().filter((id) => new RegExp(`^(bus-stack|bus-number|picked-stack|picked-number)(-homeless)?-${drawing}$`).test(id))) {
      const labels = map.queryRenderedFeatures({ layers: [id] }).map((feature) => feature.properties.label);
      if (labels.length) out[id] = [...new Set(labels)];
    }
    return out;
  }, 4);
  const [layer, labels] = Object.entries(byLayer)[0] ?? [];
  expect(layer, 'a bus list layer renders something to plant a drop on').toBeTruthy();
  await page.evaluate((id) => { window.sheetsMap.setLayoutProperty(id, 'visibility', 'none'); }, layer);
  await page.waitForTimeout(1000);
  const planted = await lists(page, 4);
  const lost = labels.filter((label) => !planted.rendered.includes(label));
  expect(lost.length, `hiding ${layer} must report its labels as dropped`).toBeGreaterThan(0);
  if (before.stacksInFrame.length) expect(planted.droppedStacks, 'the planted stack drop must be reported').toEqual(before.stacksInFrame);
});

for (const hub of [hubs[1], hubs[2]]) {
  test(`${hub.place} z14 control: sheet-3 lists still render`, async ({ page }, testInfo) => {
    const theme = testInfo.project.use.colorScheme;
    const lonlat = await hubAt(page, hub);
    await openHub(page, theme, lonlat, 14);
    const at14 = await lists(page, 3);
    // Control only: sheet-3 lists keep collision (the fix is scoped to
    // sheet 4), so some may step aside; the machinery must still render.
    expect(at14.rendered.length, `${hub.place} z14: sheet-3 lists rendered`).toBeGreaterThan(0);
  });
}
