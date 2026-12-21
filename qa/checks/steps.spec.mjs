// The front page keeps fractional cameras through controls, gestures and links.
import { DRAWINGS, LOWEST, HIGHEST } from '../../public/js/sheets/style.js';
import { isSoftwareRenderer, softwareRendererReason } from '../lib/renderer.mjs';
import { test, expect } from './sheets-fixture.mjs';

const zoom = (page) => page.evaluate(() => window.sheetsMap.getZoom());

async function open(sheetPage, at) {
  const { hub } = await (await sheetPage.page.request.get('/data/sheets.json')).json();
  await sheetPage.goto(`#${at}/${hub[1]}/${hub[0]}`);
  return hub;
}

test('zoom buttons ease one level and the fractional camera survives reload', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, 12.6);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(13.6, 5);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(13.6, 5);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(12.6, 5);
});

test('two rapid touch taps advance two levels even if Safari drops a click', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await page.addInitScript(() => {
    let taps = 0;
    addEventListener('click', (e) => {
      if (e.target.id !== 'in' || ++taps !== 2) return;
      e.stopImmediatePropagation();
      e.preventDefault();
    }, true);
  });
  await open(sheetPage, 11.3);
  const b = await page.locator('#in').boundingBox();
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(13.5, 5);
});

test('#508: + taps from the opening view rest past the label grow, not on its edge', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, DRAWINGS.find((d) => d.opens).zoom);
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await sheetPage.settled();
    const at = await zoom(page);
    const drawing = DRAWINGS.findLast((d) => d.zoom <= at);
    // Resting within the first half zoom of a drawing means its new labels
    // are still growing (style.js smoothLayer) — the #508 fault.
    expect(at - drawing.zoom).toBeGreaterThanOrEqual(0.5);
  }
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await sheetPage.settled();
  const back = await zoom(page);
  expect(back - DRAWINGS.findLast((d) => d.zoom <= back).zoom).toBeGreaterThanOrEqual(0.5);
});

test('the whole-district control frames the network from a fractional zoom', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, 15.7);
  await page.getByRole('button', { name: 'Show whole district' }).tap();
  await sheetPage.settled();
  expect(await zoom(page)).toBeLessThan(DRAWINGS[1].zoom);
  const fits = await page.evaluate(async () => {
    const { frame: [w, s, e, n] } = await (await fetch('/data/sheets.json')).json();
    const map = window.sheetsMap;
    const a = map.project([w, n]), b = map.project([e, s]);
    return a.x >= 0 && a.y >= 0 && b.x <= map.getContainer().clientWidth && b.y <= map.getContainer().clientHeight;
  });
  expect(fits).toBe(true);
});

test('zoom buttons clamp at both camera limits', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, HIGHEST - 0.2);
  await page.locator('#in').click();
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(HIGHEST, 5);
  await expect(page.locator('#in')).toBeDisabled();
  await page.evaluate((min) => { window.sheetsMap.jumpTo({ zoom: min + 0.2 }); }, LOWEST);
  await sheetPage.settled();
  await page.locator('#out').click();
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(LOWEST, 5);
  await expect(page.locator('#out')).toBeDisabled();
});

test('a pinch settles at its own fractional zoom', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, 12.25);
  const touch = await page.context().newCDPSession(page);
  const points = (half) => [{ x: 190 - half, y: 330, id: 1 }, { x: 190 + half, y: 330, id: 2 }];
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(45) });
  for (const half of [51, 56, 60, 65, 70]) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(half) });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.detach();
  await sheetPage.settled();
  const at = await zoom(page);
  expect(at).toBeGreaterThan(12.4);
  expect(Math.abs(at - Math.round(at))).toBeGreaterThan(0.02);
  expect(Number(new URL(page.url()).hash.split('/')[0].slice(1))).toBeCloseTo(at, 2);
});

test('a map double tap zooms one level about the tapped point', async ({ sheetPage }) => {
  const { page } = sheetPage;
  await open(sheetPage, 12.3);
  const [x, y] = [155, 325];
  const project = () => page.evaluate(([x, y]) => window.sheetsMap.unproject([x, y]).toArray(), [x, y]);
  const anchor = await project();
  const touch = await page.context().newCDPSession(page);
  const start = Date.now() / 1000 - 0.08;
  for (const t of [0, 0.06]) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }], timestamp: start + t });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: start + t + 0.02 });
  }
  await touch.detach();
  await sheetPage.settled();
  expect(await zoom(page)).toBeCloseTo(13.3, 5);
  const at = await project();
  expect(at[0]).toBeCloseTo(anchor[0], 4);
  expect(at[1]).toBeCloseTo(anchor[1], 4);
});

// The sweep below is judged on frame pixels, so it only means something on a
// GPU: a software renderer drops frames and leaves incoming drawings loading,
// which is how it failed on GitHub's Linux runners (#1035, #1074). On a Mac ask
// for the GPU (headless Chromium otherwise draws in software,
// qa/perf/browser-args.mjs); SOFTWARE_GL=1 keeps the software path on purpose.
// Wherever the probe in the test finds software GL it skips, stating why,
// never silently. The blank-frame assertion itself is unchanged.
if (process.platform === 'darwin' && !process.env.SOFTWARE_GL) {
  test.use({ launchOptions: { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] } });
}

test('a continuous zoom sweep keeps a transit drawing visible through the handoffs', async ({ sheetPage }) => {
  const { page } = sheetPage;
  const renderer = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return 'no WebGL';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  });
  test.skip(isSoftwareRenderer(renderer), softwareRendererReason(renderer));
  await open(sheetPage, DRAWINGS[0].zoom);
  // Hide everything a rider reads except the transit lines, so every
  // non-background pixel below is transit ink and a blank handoff frame
  // cannot hide behind the basemap. Nothing here changes what riders get.
  await page.evaluate(() => {
    const map = window.sheetsMap;
    for (const { id, type, source } of map.getStyle().layers) {
      const transit = type === 'line' && /^(rail|bus)-/.test(id) && source && !/^ground/.test(String(source));
      if (type !== 'background' && !transit) map.setLayoutProperty(id, 'visibility', 'none');
    }
    map.triggerRepaint();
  });
  await sheetPage.settled();
  const { frames, background } = await page.evaluate(async () => {
    const map = window.sheetsMap;
    const canvas = map.getCanvas();
    // Read the canvas inside the render callback: that is the one moment the
    // WebGL drawing buffer holds the frame. gl.readPixels comes back all zero
    // under headless SwiftShader, so the read goes through a 2D copy instead.
    const copy = document.createElement('canvas');
    copy.width = 96;
    copy.height = Math.max(1, Math.round(96 * canvas.clientHeight / canvas.clientWidth));
    const ctx = copy.getContext('2d', { willReadFrequently: true });
    const hex = map.getPaintProperty('ground', 'background-color');
    const background = /^#[0-9a-f]{6}$/i.test(String(hex)) ? hex : null;
    const ink = () => {
      ctx.drawImage(canvas, 0, 0, copy.width, copy.height);
      const { data } = ctx.getImageData(0, 0, copy.width, copy.height);
      if (!background) {
        const counts = new Map();
        for (let i = 0; i < data.length; i += 4) {
          const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        return data.length / 4 - Math.max(...counts.values());
      }
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16));
      let n = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) > 6) n++;
      }
      return n;
    };
    const frames = [];
    const measure = () => {
      if (!map.isZooming()) return;
      frames.push({ zoom: +map.getZoom().toFixed(3), ink: ink() });
    };
    map.on('render', measure);
    const ended = map.once('moveend');
    map.easeTo({ zoom: 16.5, duration: 7000, easing: (t) => t });
    await ended;
    map.off('render', measure);
    return { frames, background };
  });
  const blank = frames.filter(({ ink }) => !ink);
  console.log(`zoom sweep: ${frames.length} frames, background ${background}, ${blank.length} with no transit`);
  expect(frames.length).toBeGreaterThan(DRAWINGS.length);
  expect(blank.map(({ zoom }) => zoom), 'frames with no transit pixels').toEqual([]);
});
