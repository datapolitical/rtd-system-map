// Range-capable static server for PMTiles measurement (qa/perf/serve.mjs has no Range).
// Usage: node qa/perf/serve-range.mjs <root> <port>
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { prepareStamp } from '../../scripts/lib/page-stamp.mjs';
const [root, port] = [process.argv[2], Number(process.argv[3])];
if (!root || !port) { console.error('usage: serve-range.mjs <root> <port>'); process.exit(2); }
// The tracked index.html can carry a #poster stamp from another build than the
// tiles on disk; strip it so a capture never serves a page with unreadable archives.
const readArchives = async () => {
  try { return JSON.parse(await readFile(join(root, 'tiles/archives.json'), 'utf8')).archives ?? []; } catch { return null; }
};
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/geo+json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.pbf': 'application/x-protobuf', '.pmtiles': 'application/octet-stream' };
createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let f = join(root, p);
  try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html'); } catch {}
  try {
    const st = await stat(f);
    const t = types[extname(f)] || 'application/octet-stream';
    const range = req.headers.range;
    if (range && f.endsWith('.pmtiles')) {
      const m = /bytes=(\d+)-(\d*)/.exec(range);
      if (m) {
        const start = Number(m[1]), end = m[2] ? Number(m[2]) : st.size - 1;
        const buf = await readFile(f);
        const slice = buf.subarray(start, Math.min(end, st.size - 1) + 1);
        res.writeHead(206, { 'content-type': t, 'content-range': `bytes ${start}-${start + slice.length - 1}/${st.size}`, 'accept-ranges': 'bytes', 'content-length': slice.length, 'cache-control': 'public, max-age=31536000, immutable' });
        res.end(slice); return;
      }
    }
    let body = await readFile(f);
    if (extname(f) === '.html') {
      const archives = await readArchives();
      if (archives) body = Buffer.from(prepareStamp(body.toString('utf8'), archives, { label: `serve ${p}` }).html);
    }
    const h = { 'content-type': t, 'cache-control': 'no-store' };
    if (/text|json|javascript|svg|protobuf/.test(t) && /gzip/.test(req.headers['accept-encoding'] || '')) { body = gzipSync(body); h['content-encoding'] = 'gzip'; }
    res.writeHead(200, h); res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(port, '127.0.0.1', () => console.log(`serve-range ${root} on ${port}`));
