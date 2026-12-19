// #987 share check: captures the Open Graph share preview image and verifies meta tags.
// Real built data on disk (public/data); served locally. Chromium, 1200x630 (600x315 @ 2x).
//   PORT=8792 node qa/987-share-check/capture.mjs
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const url = arg('url', `http://127.0.0.1:${process.env.PORT ?? 8792}`).replace(/\/$/, '');
const out = arg('out', 'qa/987-share-check');

await mkdir(here(`../../${out}`), { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
try {
  // Capture the share preview image (og.png) - dark theme, zoom 12, central Denver
  const context = await browser.newContext({ viewport: { width: 600, height: 315 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto(`${url}/#12/39.7500/-105.0085`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForFunction(() => window.sheetsReady && window.sheetsMap?.loaded(), null, { timeout: 60_000 });
  // Hide UI elements (buttons, credit, etc.) as og-image.mjs does
  await page.addStyleTag({ content: 'body > :not(main):not(#map):not(.maplibregl-map), main > :not(#map):not(.maplibregl-map) { visibility: hidden !important } .maplibregl-control-container { display: none !important }' });
  await page.waitForTimeout(500); // let styles apply
  
  const shareImage = `${out}/og-capture.png`;
  await page.screenshot({ path: here(`../../${shareImage}`) });
  
  const camera = await page.evaluate(() => { const m = window.sheetsMap; const c = m.getCenter(); return { zoom: m.getZoom(), lat: c.lat, lon: c.lng }; });
  manifest.push({ view: 'share-preview', theme: 'dark', file: shareImage, camera });
  console.log(`${shareImage} <- share preview ${camera.zoom} ${camera.lat.toFixed(5)},${camera.lon.toFixed(5)}`);
  
  // Also capture light theme for comparison
  const contextLight = await browser.newContext({ viewport: { width: 600, height: 315 }, deviceScaleFactor: 2, colorScheme: 'light' });
  const pageLight = await contextLight.newPage();
  await pageLight.goto(`${url}/#12/39.7500/-105.0085`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await pageLight.waitForFunction(() => window.sheetsReady && window.sheetsMap?.loaded(), null, { timeout: 60_000 });
  await pageLight.addStyleTag({ content: 'body > :not(main):not(#map):not(.maplibregl-map), main > :not(#map):not(.maplibregl-map) { visibility: hidden !important } .maplibregl-control-container { display: none !important }' });
  await pageLight.waitForTimeout(500);
  
  const shareImageLight = `${out}/og-capture-light.png`;
  await pageLight.screenshot({ path: here(`../../${shareImageLight}`) });
  
  const cameraLight = await pageLight.evaluate(() => { const m = window.sheetsMap; const c = m.getCenter(); return { zoom: m.getZoom(), lat: c.lat, lon: c.lng }; });
  manifest.push({ view: 'share-preview', theme: 'light', file: shareImageLight, camera: cameraLight });
  console.log(`${shareImageLight} <- share preview (light) ${cameraLight.zoom} ${cameraLight.lat.toFixed(5)},${cameraLight.lon.toFixed(5)}`);
  
  await context.close();
  await contextLight.close();
} finally {
  await browser.close();
}

// Verify the generated images
for (const item of manifest) {
  const imgPath = here(`../../${item.file}`);
  const buf = await readFile(imgPath);
  const hash = createHash('sha256').update(buf).digest('hex').slice(0, 10);
  item.hash = hash;
  item.size = buf.length;
  console.log(`${item.file}: ${buf.length} bytes, sha256:${hash}`);
}

// Verify index.html meta tags
const indexPath = here('../../public/index.html');
const indexHtml = await readFile(indexPath, 'utf8');

const ogTags = {
  'og:title': /<meta property="og:title" content="([^"]+)"/,
  'og:description': /<meta property="og:description" content="([^"]+)"/,
  'og:image': /<meta property="og:image" content="([^"]+)"/,
  'og:image:width': /<meta property="og:image:width" content="([^"]+)"/,
  'og:image:height': /<meta property="og:image:height" content="([^"]+)"/,
  'og:image:alt': /<meta property="og:image:alt" content="([^"]+)"/,
  'twitter:card': /<meta name="twitter:card" content="([^"]+)"/,
};

const metaResults = {};
for (const [tag, regex] of Object.entries(ogTags)) {
  const match = indexHtml.match(regex);
  metaResults[tag] = match ? match[1] : 'MISSING';
  console.log(`${tag}: ${metaResults[tag]}`);
}

manifest.push({ metaTags: metaResults });

await writeFile(here(`./manifest.json`), JSON.stringify(manifest, null, 1));
console.log(`captured ${manifest.length} share check items into ${out}`);
