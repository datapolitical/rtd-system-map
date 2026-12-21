// Serve the dev site without editing a tracked file.
//
// public/index.html is tracked and carries #poster's stamp from the last
// deploy, while public/tiles is this checkout's build. A stamp naming archives
// that are not on disk makes every PMTiles read fail ("wrong magic") and the
// map draws no transit (#1015). The dev server used to strip that stamp in
// place, editing a tracked file; a later npm test in the same job then failed
// on the stripped page (#1070). Instead, build a serving directory under the
// gitignored .wrangler/: every public/ entry is a symlink, index.html is a copy
// with a mismatched stamp stripped. public/ itself is never written.
import { access, copyFile, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { preparePage } from '../prepare-page.mjs';

// The dev server's static asset server has no byte-range support (miniflare
// serves the whole file whatever Range asks), so a PMTiles read on it gets 200
// and the archive, and a slow-network measurement counts bytes the live site
// never sends (#1077). The one Function can answer the ranges itself
// (functions/_middleware.js), but only if the archives reach it: the tracked
// public/_routes.json excludes all of /tiles. This dev copy keeps every other
// exclusion and lets only /tiles/*.pmtiles through: archives.json stays out,
// and loose tiles keep their /tiles/<set>/<z>/<x>/<y>.pbf shape (4 segments).
async function devRoutes(routesPath) {
  const routes = JSON.parse(await readFile(routesPath, 'utf8'));
  const exclude = [];
  for (const rule of routes.exclude ?? []) {
    if (rule === '/tiles/*') exclude.push('/tiles/archives.json', '/tiles/*/*/*/*');
    else exclude.push(rule);
  }
  return `${JSON.stringify({ ...routes, exclude }, null, 2)}\n`;
}

/**
 * Build the directory the dev server serves.
 * @returns {Promise<{serveDir: string, stale: boolean, reason: string|null}>}
 */
export async function prepareServeDir({
  publicDir = 'public',
  serveDir = '.wrangler/serve',
  tiles = path.join(publicDir, 'tiles'),
  label = 'dev',
} = {}) {
  // A previous run's links may point at a build that is gone; start clean so
  // the served set is exactly this public/.
  await rm(serveDir, { recursive: true, force: true });
  await mkdir(serveDir, { recursive: true });
  for (const name of await readdir(publicDir)) {
    const from = path.resolve(publicDir, name);
    const to = path.join(serveDir, name);
    // index.html is the one file rewritten; everything else stays the very
    // same bytes through the link (tiles, data, vendor, headers, redirects).
    if (name === 'index.html') await copyFile(from, to);
    // _routes.json is rewritten too: dev only, so the archive ranges reach the
    // Function that can answer them (see devRoutes above). The tracked file is
    // never written.
    else if (name === '_routes.json' && await access(from).then(() => true, () => false)) await writeFile(to, await devRoutes(from));
    else await symlink(from, to);
  }
  const { stale, reason } = await preparePage({ page: path.join(serveDir, 'index.html'), tiles, label });
  return { serveDir, stale, reason };
}

/** Remove a serving directory made by prepareServeDir. */
export async function removeServeDir(serveDir = '.wrangler/serve') {
  await rm(serveDir, { recursive: true, force: true });
}
