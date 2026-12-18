import { port as envPort } from '../../scripts/lib/ports.mjs';
// Static server for profiling only: serves <root> on 127.0.0.1:<port>, gzip for text.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { prepareStamp } from '../../scripts/lib/page-stamp.mjs';
const [root, port] = [process.argv[2], Number(process.argv[3] || envPort('PORT', 8788))];
// The tracked index.html can carry a #poster stamp from another build than the
// tiles on disk; strip it so a capture never serves a page with unreadable archives.
const readArchives = async () => {
  try { return JSON.parse(await readFile(join(root, 'tiles/archives.json'), 'utf8')).archives ?? []; } catch { return null; }
};
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/geo+json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.pbf': 'application/x-protobuf' };
createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let f = join(root, p);
  try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html'); } catch {}
  try {
    let body = await readFile(f);
    if (extname(f) === '.html') {
      const archives = await readArchives();
      if (archives) body = Buffer.from(prepareStamp(body.toString('utf8'), archives, { label: `serve ${p}` }).html);
    }
    const t = types[extname(f)] || 'application/octet-stream';
    const h = { 'content-type': t, 'cache-control': 'no-store' };
    if (/text|json|javascript|svg|protobuf/.test(t) && /gzip/.test(req.headers['accept-encoding'] || '')) { body = gzipSync(body); h['content-encoding'] = 'gzip'; }
    res.writeHead(200, h); res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(port, '127.0.0.1');
