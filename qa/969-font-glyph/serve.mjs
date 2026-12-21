// A small static server for the built site, for load measurements: unlike
// `wrangler pages dev` it answers Range requests (pmtiles reads ranges, not whole
// archives), and like Cloudflare it brotli-compresses the protobuf and text
// types. Usage: node qa/969-font-glyph/serve.mjs [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../public/', import.meta.url));
const PORT = Number(process.argv[2] || process.env.PORT || 8790);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json',
  '.pmtiles': 'application/octet-stream', '.pbf': 'application/x-protobuf',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.json', '.css', '.svg', '.pbf']);

const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
    return;
  }
  const ext = path.extname(file);
  let body = fs.readFileSync(file);
  const headers = {
    'Content-Type': TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.pmtiles' ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate',
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*',
  };
  const accepts = /(^|,)\s*br\b/.test(req.headers['accept-encoding'] || '') && COMPRESSIBLE.has(ext);
  if (accepts) {
    body = zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } });
    headers['Content-Encoding'] = 'br';
    headers.Vary = 'Accept-Encoding';
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && ext === '.pmtiles') {
    const total = body.length;
    let start = range[1] === '' ? Math.max(0, total - Number(range[2])) : Number(range[1]);
    let end = range[1] === '' || range[2] === '' ? total - 1 : Math.min(Number(range[2]), total - 1);
    if (start > end || start >= total) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` }).end();
      return;
    }
    const slice = body.subarray(start, end + 1);
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': slice.length });
    res.end(req.method === 'HEAD' ? undefined : slice);
    return;
  }
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
});
server.listen(PORT, '127.0.0.1', () => console.log(`serving ${ROOT} on http://127.0.0.1:${PORT}`));
