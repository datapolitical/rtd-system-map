// Copies public/ to <out>/<name>/ with one change to index.html per variant, to measure what
// each change would save before it is made for real. Experiments only; nothing here ships.
//   node qa/perf/variants.mjs <out>      then serve each <out>/<name> and run timing-readout.mjs
import { cpSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const out = process.argv[2];
const html = readFileSync('public/index.html', 'utf8');
const ver = readFileSync('public/vendor/maplibre-gl.mjs', 'utf8').match(/`(\d+\.\d+\.\d+)`;function u\(e,t\)/)?.[1];
const noParallel = (h) => h.replace('if (gl && parallel) {', 'if (gl) {').replace('made.every((p) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))', 'made.every((p) => (parallel ? gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR) : true))');
const preload = (h) => h.replace('<script>\n  window.early', `<script>fetch('/vendor/maplibre-gl-worker.mjs?v=${ver}');</script>\n<script>\n  window.early`);
const V = { base: (h) => h, nopar: noParallel, preload, both: (h) => preload(noParallel(h)) };
for (const [name, f] of Object.entries(V)) {
  const dir = `${out}/${name}`; mkdirSync(dir, { recursive: true });
  cpSync('public', dir, { recursive: true });
  const h = f(html);
  if (name !== 'base' && h === html) throw new Error(`variant ${name} changed nothing`);
  writeFileSync(`${dir}/index.html`, h);
}
console.log('variants written, maplibre', ver);
