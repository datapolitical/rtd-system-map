// #poster's build stamp (data-archives, data-ranges, data-early) is written by
// scripts/poster.mjs at deploy time and lives in tracked public/index.html. A
// checkout's public/tiles can be a different build (a fresh worktree borrowing
// the data cache, or a capture job serving the checkout), and then the page
// trusts archive names that are not on disk: PMTiles reads come back "wrong
// magic", no transit draws, and only the keep-off-controls layer renders.
//
// These helpers compare the stamp with the archives actually served and remove
// it (captures), or fail with a clear message (builds), before the page is used.
// Removing it is safe: the page falls back to this build's archives.json.

export const STAMP_ATTRS = ['data-archives', 'data-ranges', 'data-early'];

const decodeAttr = (s) => s.replaceAll('&quot;', '"').replaceAll('&amp;', '&').replaceAll('&lt;', '<');

const posterTag = (html) => /<div id="poster"[^>]*>/.exec(html)?.[0] ?? null;

const attrValue = (tag, name) => {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return m ? decodeAttr(m[1]) : null;
};

/** The archive files the #poster stamp names (from data-archives and data-ranges), or null when there is no stamp. */
export function stampedFiles(html) {
  const tag = posterTag(html);
  if (!tag) return null;
  const files = new Set();
  const archives = attrValue(tag, 'data-archives');
  if (archives) {
    try { for (const a of JSON.parse(archives)) if (a?.file) files.add(a.file); } catch { return new Set(['<data-archives is not JSON>']); }
  }
  const ranges = attrValue(tag, 'data-ranges');
  if (ranges) {
    try { for (const v of Object.values(JSON.parse(ranges))) if (Array.isArray(v) && v[0]) files.add(v[0]); } catch { files.add('<data-ranges is not JSON>'); }
  }
  return files.size ? files : null;
}

/** Why the #poster stamp does not match the archives on disk, or null when it does (or there is none). */
export function stampMismatch(html, archives) {
  if (!posterTag(html)) return 'index.html has no <div id="poster"> tag';
  const stamped = stampedFiles(html);
  if (!stamped) return null; // no stamp: the page reads archives.json itself
  const have = new Set((archives ?? []).map((a) => a.file));
  const missing = [...stamped].filter((f) => !have.has(f));
  const extra = [...have].filter((f) => !stamped.has(f));
  if (!missing.length && !extra.length) return null;
  const list = (xs) => `${xs.slice(0, 3).join(', ')}${xs.length > 3 ? ` and ${xs.length - 3} more` : ''}`;
  return `#poster stamp names ${stamped.size} archive files but public/tiles/archives.json lists ${have.size}`
    + `${missing.length ? `; not on disk: ${list(missing)}` : ''}`
    + `${extra.length ? `; not stamped: ${list(extra)}` : ''}`;
}

/** Remove the build stamp from #poster, leaving every other attribute as it is. */
export function stripStamp(html) {
  return html.replace(/<div id="poster"[^>]*>/, (tag) => tag.replace(/\s(?:data-archives|data-ranges|data-early)="[^"]*"/g, ''));
}

/**
 * Prepare index.html for local serving.
 *   mode 'strip' (default, captures): remove a mismatched stamp and warn loudly.
 *   mode 'fail' (builds): throw instead, so a stale stamp is never silently shipped.
 * A matching stamp, or none, is left untouched. Returns { html, stale, reason }.
 */
export function prepareStamp(html, archives, { mode = 'strip', label = 'page' } = {}) {
  const reason = stampMismatch(html, archives);
  if (!reason) return { html, stale: false, reason: null };
  if (mode === 'fail') throw new Error(`${label}: stale tile stamp: ${reason}. Rebuild the site (npm run build:sheets) or strip the stamp.`);
  console.warn(`${label}: WARNING stale tile stamp: ${reason}; stripping data-archives/data-ranges/data-early so the page uses this build's archives.json`);
  return { html: stripStamp(html), stale: true, reason };
}
