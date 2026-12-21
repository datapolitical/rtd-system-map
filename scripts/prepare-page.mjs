// Keep the served page's #poster tile stamp in step with the tiles on disk.
//
//   node scripts/prepare-page.mjs [--fail] [--page public/index.html] [--tiles public/tiles]
//
// public/index.html is tracked and carries the stamp of the last deploy, while
// public/tiles is gitignored build output. A checkout that reuses a cached
// build, or recuts tiles for newer code, then serves archive names that do not
// exist: every PMTiles read comes back "wrong magic", no transit draws, and a
// capture only shows the ground. scripts/lib/page-stamp.mjs explains it.
//
// Default: strip a mismatched stamp (the page falls back to archives.json) and
// warn. --fail: throw instead, for a build that must never ship a stale stamp.
// A matching stamp, or no archives.json yet, is left alone. Run by
// scripts/lib/serve-page.mjs on the dev server's serving copy, so every served
// map is either stamped correctly or unstamped, never stamped wrong, and the
// tracked page is never edited (#1070).
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { prepareStamp } from './lib/page-stamp.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };

/** @returns {Promise<{stale: boolean, reason: string|null}>} */
export async function preparePage({ page = 'public/index.html', tiles = 'public/tiles', mode = 'strip', label = 'prepare-page' } = {}) {
  let html;
  try { html = await readFile(page, 'utf8'); } catch { return { stale: false, reason: null }; }
  let raw;
  try {
    raw = await readFile(`${tiles}/archives.json`, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    console.warn(`${label}: no ${tiles}/archives.json; leaving #poster's stamp alone`);
    return { stale: false, reason: null };
  }
  let doc;
  try {
    doc = JSON.parse(raw);
  } catch (err) {
    // A truncated or HTML manifest is a failed/racing build, never "no build yet":
    // fail loudly instead of leaving a stamp that names other archives.
    throw new Error(`${label}: ${tiles}/archives.json is not valid JSON (${err.message}); a build may still be running or failed`);
  }
  const archives = Array.isArray(doc) ? doc : doc.archives ?? [];
  const out = prepareStamp(html, archives, { mode, label });
  if (out.stale) await writeFile(page, out.html);
  return { stale: out.stale, reason: out.reason };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await preparePage({
    page: opt('--page', 'public/index.html'),
    tiles: opt('--tiles', 'public/tiles'),
    mode: args.includes('--fail') ? 'fail' : 'strip',
  });
}
