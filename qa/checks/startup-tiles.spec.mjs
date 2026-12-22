import { test, expect } from './quiet-fixture.mjs';
import { DRAWINGS, drawingAt } from '../../public/js/sheets/style.js';

// The build publishes its tiles packed into PMTiles archives (#297), so the
// page never requests /tiles/<set>/<z>/<x>/<y>.pbf: it reads byte ranges of
// /tiles/<family>-<band>-<hash>.pmtiles instead. These checks name a request
// by the archive's family (ground, sheet-0, sheet-1, ...), read from the
// archive list the page itself uses, never by a tile path that no longer
// exists.
async function archiveFamilies(page) {
  const response = await page.request.get('/tiles/archives.json');
  expect(response.ok()).toBe(true);
  const { archives } = await response.json();
  return new Map(archives.map(({ file, family }) => [file, family]));
}

function familyOf(families, url) {
  const path = new URL(url).pathname;
  if (!path.startsWith('/tiles/')) return null;
  return families.get(path.slice('/tiles/'.length)) ?? null;
}

test('cold opening shares its tiles and defers neighbouring drawings until movement', async ({ page }, testInfo) => {
  const families = await archiveFamilies(page);
  // Every archive read by the page: which family, which file, which bytes.
  const reads = [];
  page.on('request', (request) => {
    const family = familyOf(families, request.url());
    if (!family) return;
    reads.push({ family, file: new URL(request.url()).pathname.split('/').pop(), range: request.headers()['range'] ?? '' });
  });
  await page.goto('/');
  await page.waitForFunction(() => window.sheetsReady);
  // Include the 5-second offline handoff and frames after the hidden layers attach.
  await page.waitForTimeout(6000);
  const opening = drawingAt(await page.evaluate(() => window.sheetsMap.getZoom()));
  await testInfo.attach('opening-archive-reads', { body: JSON.stringify(reads, null, 2), contentType: 'application/json' });
  // What the page asks for, not what the host sends: a host may answer a
  // range request with the whole archive (Cloudflare Pages does, pmtiles.js),
  // and the loader slices it. The ranges are the bytes the page needs.
  const groundReads = reads.filter(({ family }) => family === 'ground');
  const width = (range) => {
    const match = /bytes=(\d+)-(\d+)/.exec(range);
    return match ? Number(match[2]) - Number(match[1]) + 1 : 0;
  };
  expect(groundReads.length).toBeGreaterThan(0);
  expect(groundReads.every(({ range }) => width(range) > 0), 'every ground read is a byte range').toBe(true);
  expect(groundReads.reduce((total, { range }) => total + width(range), 0), 'cold basemap byte budget').toBeLessThan(300_000);
  const sheets = [...new Set(reads.filter(({ family }) => family.startsWith('sheet-')).map(({ family }) => family))];
  expect(sheets.length).toBeGreaterThan(0);
  // The opening drawing and the coarse coverage warmed beside it (drawing-handoff.js,
  // warm) may load; a finer drawing must wait until the reader zooms.
  expect(sheets).toContain(`sheet-${opening.id}`);
  // The whole-district drawing keeps the district's local lettering as fallback
  // (drawing-handoff.js: active.whole adds DRAWINGS[1]).
  const fallback = opening.whole ? `sheet-${DRAWINGS[1].id}` : null;
  const finer = sheets.filter((family) => family !== fallback && DRAWINGS.find((drawing) => `sheet-${drawing.id}` === family).zoom > opening.zoom);
  expect(finer, 'no finer drawing is loaded before movement').toEqual([]);
  expect(reads.every(({ range }) => range), 'every archive read is a byte range').toBe(true);
  const keys = reads.map(({ file, range }) => `${file}|${range}`);
  expect(keys.length, 'each opening range is fetched by the page only once').toBe(new Set(keys).size);

  // Warming must still begin ahead of a boundary once the reader zooms.
  const next = DRAWINGS[DRAWINGS.indexOf(opening) + 1];
  if (next) {
    await page.evaluate((zoom) => { window.sheetsMap.easeTo({ zoom, duration: 1000, essential: true }); }, next.zoom - 0.25);
    await expect.poll(() => reads.some(({ family }) => family === `sheet-${next.id}`)).toBe(true);
  }
});

test('a district opening prepares only its local lettering fallback', async ({ page }, testInfo) => {
  const families = await archiveFamilies(page);
  const response = await page.request.get('/data/sheets.json');
  expect(response.ok()).toBe(true);
  const { hub } = await response.json();
  const [district, local] = DRAWINGS;
  const sources = new Set();
  page.on('request', (request) => {
    const family = familyOf(families, request.url());
    if (family?.startsWith('sheet-')) sources.add(family);
  });
  await page.goto(`/#${district.zoom}/${hub[1]}/${hub[0]}`);
  await page.waitForFunction(() => window.sheetsReady);
  await testInfo.attach('district-opening-sources', { body: JSON.stringify([...sources]), contentType: 'application/json' });
  expect([...sources].sort()).toEqual([`sheet-${district.id}`, `sheet-${local.id}`].sort());
});
