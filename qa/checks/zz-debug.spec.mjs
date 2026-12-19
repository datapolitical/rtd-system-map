import { test } from '@playwright/test';
import { test as sheetTest } from './sheets-fixture.mjs';

// Temporary diagnostic (not part of the checks): prints page-error stacks for
// the zoom paths and shows what happens to a touch tap on the Key's close.
test('debug: zoom pageerror stacks', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.stack || e.message);
    console.log('PAGEERROR', testInfo.project.name, JSON.stringify(e.stack || e.message));
  });
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('CONSOLE-ERROR', testInfo.project.name, m.text());
  });
  const theme = testInfo.project.name.endsWith('dark') ? 'dark' : 'light';
  await page.goto(`/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.isStyleLoaded());
  const settle = async () => {
    await page.waitForTimeout(600);
    await page.waitForFunction(() => !window.sheetsMap.isMoving() && window.sheetsMap.areTilesLoaded());
  };
  for (let i = 0; i < 4; i++) { await page.getByRole('button', { name: 'Zoom in' }).click(); await settle(); }
  await page.evaluate(() => { window.sheetsMap.jumpTo({ zoom: 16.4 }); });
  await settle();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await settle();
  await page.evaluate(() => { window.sheetsMap.jumpTo({ zoom: 9.2 }); });
  await settle();
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await settle();
  console.log('THEME', theme, 'ERROR-COUNT', errors.length);
});

test('debug: key tap hit test', async ({ page }, testInfo) => {
  const theme = testInfo.project.name.endsWith('dark') ? 'dark' : 'light';
  await page.goto(`/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady);
  const centre = async (sel) => {
    const b = await page.locator(sel).boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  await page.evaluate(() => {
    window.__pu = [];
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click']) {
      document.addEventListener(type, (e) => window.__pu.push([type, e.pointerType ?? '', e.target.id || e.target.tagName, Math.round(e.clientX), Math.round(e.clientY)]), true);
    }
  });
  const t = await centre('#key-toggle');
  console.log('KEY toggle centre', t, 'top', await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, t));
  await page.touchscreen.tap(...t);
  await page.waitForFunction(() => !document.querySelector('#key-panel').hidden);
  const c = await centre('#key-close');
  console.log('KEY close centre', c, 'top', await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, c),
    'box', JSON.stringify(await page.locator('#key-close').boundingBox()));
  await page.touchscreen.tap(...c);
  await page.waitForTimeout(300);
  console.log('KEY events after close tap', JSON.stringify(await page.evaluate(() => window.__pu)));
  console.log('KEY panel hidden after close tap', await page.evaluate(() => document.querySelector('#key-panel').hidden));
  // Does the handler itself work if the event is delivered to the button?
  console.log('KEY dispatch pointerup on close -> hidden', await page.evaluate(([x, y]) => {
    const el = document.querySelector('#key-close');
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, isPrimary: true, pointerType: 'touch', clientX: x, clientY: y }));
    return document.querySelector('#key-panel').hidden;
  }, c));
});

sheetTest('debug: key tap with dropped clicks, exactly as key.spec', async ({ sheetPage }, testInfo) => {
  const { page } = sheetPage;
  await page.addInitScript(() => {
    addEventListener('click', (e) => {
      if (e.target.id !== 'key-toggle' && e.target.id !== 'key-close') return;
      e.stopImmediatePropagation();
      e.preventDefault();
    }, true);
  });
  await sheetPage.goto('');
  const step = async (label, sel) => {
    const box = await page.locator(sel).boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id || document.elementFromPoint(x, y)?.tagName, [x, y]);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(50);
    const hidden = await page.evaluate(() => document.querySelector('#key-panel').hidden);
    console.log('EXACT', testInfo.project.name, label, 'tapAt', JSON.stringify(box), 'topBeforeTap', top, 'hiddenAfter', hidden);
    if (label.startsWith('open') && hidden) throw new Error('open tap did not open');
    if (label.startsWith('close') && !hidden) throw new Error('close tap did not close');
  };
  await step('open', '#key-toggle');
  await step('close', '#key-close');
  await step('open2', '#key-toggle');
  await step('close2', '#key-toggle');
});

const wireFaults = (page) => {
  page.on('request', (r) => { if (r.url().includes('/faults')) console.log('FAULT-REQ', r.method(), r.url()); });
  page.on('response', (r) => { if (r.url().includes('/faults')) console.log('FAULT-RES', r.status(), r.url()); });
  page.on('pageerror', (e) => console.log('FAULT-PAGEERR', e.stack || e.message));
};
const hookManifest = async (page, commit) => {
  await page.addInitScript((c) => {
    const original = window.fetch;
    window.fetch = (input, options) => {
      const url = String(input?.url ?? input);
      if (!url.includes('/deploy-manifest.json')) return original(input, options);
      window.__manifestRequested = true;
      return Promise.resolve(new Response(JSON.stringify({ commit: c }), { status: 200, headers: { 'content-type': 'application/json' } }));
    };
  }, commit);
};
const dump = async (page, label) => {
  const res = await page.request.get('/faults');
  const text = await res.text();
  console.log(label, 'collector', res.status(), text.slice(0, 400),
    'sent', JSON.stringify(await page.evaluate(() => [...(window.__faultReporter?.sent ?? [])])));
};

test('debug faults: js error', async ({ page }) => {
  wireFaults(page);
  await hookManifest(page, 'dbg-js-' + Math.random().toString(36).slice(2, 7));
  await page.goto('/?theme=light', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.__faultReporter && window.__manifestRequested);
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { error: new TypeError('injected #305') })));
  await page.waitForTimeout(1000);
  await dump(page, 'DBG-JS');
});

test('debug faults: tile failure', async ({ page }) => {
  wireFaults(page);
  await page.addInitScript(() => {
    window.__failTiles = false;
    const original = window.fetch;
    window.fetch = (input, options) => {
      const url = String(input?.url ?? input);
      if (window.__failTiles && /\/tiles\//.test(url)) return Promise.reject(new TypeError('injected tile failure (#305)'));
      return original(input, options);
    };
  });
  await hookManifest(page, 'dbg-tile-' + Math.random().toString(36).slice(2, 7));
  await page.goto('/?theme=light', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.__faultReporter && window.__manifestRequested);
  await page.evaluate(() => { window.__failTiles = true; window.sheetsMap.easeTo({ zoom: window.sheetsMap.getZoom() + 0.5, duration: 500, essential: true }); });
  await page.waitForTimeout(1500);
  await dump(page, 'DBG-TILE');
});

test('debug faults: transit gap', async ({ page }) => {
  wireFaults(page);
  await hookManifest(page, 'dbg-gap-' + Math.random().toString(36).slice(2, 7));
  await page.goto('/?theme=light', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsReady && window.__faultReporter && window.__manifestRequested);
  await page.evaluate(async () => {
    const map = window.sheetsMap;
    const layers = map.getStyle().layers.filter(({ id }) => /^(rail|bus)-/.test(id));
    const saved = layers.map(({ id }) => [id, map.getFilter(id)]);
    for (const { id } of layers) map.setFilter(id, ['boolean', false]);
    const all = map.getStyle().layers;
    const ids = (pred) => all.filter(pred).map((l) => l.id).filter((id) => map.getLayer(id));
    const rail = ids(({ id, type }) => type === 'line' && id.startsWith('rail-'));
    const bus = ids(({ id, type }) => type === 'line' && id.startsWith('bus-'));
    const base = ids(({ id, source, type, layout }) =>
      (typeof source === 'string' && source.startsWith('ground')) ||
      (type === 'line' && id.startsWith('roads-')) ||
      (type === 'symbol' && layout?.['text-field'] && !id.startsWith('keep-')));
    const groundLayers = map.getStyle().layers.filter((l) => typeof l.source === 'string' && l.source.startsWith('ground'));
    let groundQuery;
    try { groundQuery = groundLayers.length ? map.queryRenderedFeatures({ layers: groundLayers.map((l) => l.id) }).length : 'none'; } catch (e) { groundQuery = 'throw:' + e.message; }
    console.log('GROUND', groundLayers.length, groundLayers.slice(0, 6).map((l) => [l.id, l.source, l.type]), 'query', groundQuery, 'baseIds', base.length);
    const q = (list) => { try { return list.length ? map.queryRenderedFeatures({ layers: list }).length : 0; } catch { return 0; } };
    window.__gap = [];
    map.on('render', () => { if (map.isMoving()) window.__gap.push([+map.getZoom().toFixed(2), q(base), q(rail), q(bus)]); });
    await new Promise((resolve) => { map.once('moveend', resolve); map.easeTo({ zoom: map.getZoom() + 1, duration: 2500, essential: true, easing: (t) => t }); });
    for (const [id, filter] of saved) map.setFilter(id, filter);
  });
  await page.waitForTimeout(1000);
  console.log('DBG-GAP frames', JSON.stringify(await page.evaluate(() => {
    const f = window.__gap;
    let run = 0, best = 0;
    for (const [, base, rail, bus] of f) { if (base > 0 && rail + bus === 0) { run++; best = Math.max(best, run); } else run = 0; }
    return { n: f.length, bestGapRun: best, first: f.slice(0, 4), last: f.slice(-2) };
  })));
  await dump(page, 'DBG-GAP');
});
