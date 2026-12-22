// Static server for the #1178 phone measurements: public/ with the live site's
// caching, byte ranges on .pmtiles, and sw.js served.
//
//   node qa/slow-phone/serve.mjs [root=public] [port=8788]
//
// Why not `npm run dev`: wrangler pages dev (4.173.1) answers root files its
// _routes.json excludes (/sw.js, /manifest.webmanifest, /og.png) with 502
// "Could not serve static asset: ENOTDIR .../sw.js/index.html", so the return
// visit cannot go through the service worker there. And the repo's static
// servers (qa/perf/serve.mjs, serve-range.mjs) send `cache-control: no-store`,
// which makes the browser fetch maplibre's worker script again for every
// Worker it starts (three times, ~310 KB extra on slow 4G). The live site
// sends `public, max-age=0, must-revalidate` with an ETag (revalidate: 304, no
// body), immutable for .pmtiles, no-cache for sw.js; this server does the same,
// so a local first visit downloads what a rider's does.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { prepareStamp } from '../../scripts/lib/page-stamp.mjs';

const [root = 'public', port = 8788] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/geo+json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.pbf': 'application/x-protobuf', '.pmtiles': 'application/octet-stream' };
const readArchives = async () => {
  try { return JSON.parse(await readFile(join(root, 'tiles/archives.json'), 'utf8')).archives ?? []; } catch { return null; }
};

createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let f = join(root, p);
  try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html'); } catch {}
  try {
    const st = await stat(f);
    const type = types[extname(f)] || 'application/octet-stream';
    const range = req.headers.range;
    if (range && f.endsWith('.pmtiles')) {
      const m = /bytes=(\d+)-(\d*)/.exec(range);
      if (m) {
        const start = Number(m[1]), end = m[2] ? Number(m[2]) : st.size - 1;
        const buf = await readFile(f);
        const slice = buf.subarray(start, Math.min(end, st.size - 1) + 1);
        res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${start}-${start + slice.length - 1}/${st.size}`, 'accept-ranges': 'bytes', 'content-length': slice.length, 'cache-control': 'public, max-age=31536000, immutable' });
        res.end(slice); return;
      }
    }
    let body = await readFile(f);
    if (extname(f) === '.html') {
      const archives = await readArchives();
      if (archives) body = Buffer.from(prepareStamp(body.toString('utf8'), archives, { label: `serve ${p}` }).html);
    }
    const etag = `"${createHash('md5').update(body).digest('hex')}"`;
    const cache = extname(f) === '.pmtiles' ? 'public, max-age=31536000, immutable' : f.endsWith('/sw.js') ? 'no-cache' : 'public, max-age=0, must-revalidate';
    const headers = { 'content-type': type, 'cache-control': cache, etag };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return; }
    if (/text|json|javascript|svg|protobuf/.test(type) && /gzip/.test(req.headers['accept-encoding'] || '')) { body = gzipSync(body); headers['content-encoding'] = 'gzip'; headers.vary = 'Accept-Encoding'; }
    res.writeHead(200, headers); res.end(req.method === 'HEAD' ? null : body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(Number(port), '127.0.0.1', () => console.log(`slow-phone serve ${root} on ${port}`));
