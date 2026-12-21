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
import { copyFile, mkdir, readdir, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import { preparePage } from '../prepare-page.mjs';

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
    else await symlink(from, to);
  }
  const { stale, reason } = await preparePage({ page: path.join(serveDir, 'index.html'), tiles, label });
  return { serveDir, stale, reason };
}

/** Remove a serving directory made by prepareServeDir. */
export async function removeServeDir(serveDir = '.wrangler/serve') {
  await rm(serveDir, { recursive: true, force: true });
}
