// #331 stage-1 pixel-diff control: own-build captures with the basenames
// bake OFF (no basenames.json at unpack) vs ON, same views, byte-compared.
// Run on the Mac queue (mac-job): node qa/331-place-names/bake-control.mjs
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, readdirSync, renameSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DATA = path.join(ROOT, 'public/data');
const PLAN = path.join(DATA, 'basenames.json');
const SAVED = path.join(DATA, 'basenames.json.bake-control');
const PORT = 8791;
const run = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });

async function serveAndCapture(label) {
  const server = spawn('npx', ['wrangler', 'pages', 'dev', 'public', '--port', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
  try {
    for (let i = 0; i < 120; i++) {
      try { const r = await fetch(`http://127.0.0.1:${PORT}/`); if (r.ok) break; } catch {}
      await new Promise((s) => setTimeout(s, 1000));
    }
    execFileSync('node', ['qa/331-place-names/capture.mjs', label], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, PORT: String(PORT) } });
  } finally { server.kill('SIGKILL'); }
}

run('npm', ['run', 'build:basenames']);
renameSync(PLAN, SAVED);
try {
  run('node', ['scripts/tiles.mjs']);
  await serveAndCapture('bakeoff');
  copyFileSync(SAVED, PLAN);
  run('node', ['scripts/tiles.mjs']);
  await serveAndCapture('bakeon');
} finally {
  if (existsSync(SAVED)) copyFileSync(SAVED, PLAN);
}

const dir = (l) => path.join(ROOT, 'qa/331-place-names', `shots-${l}`);
const a = readdirSync(dir('bakeoff')).filter((f) => f.endsWith('.png')).sort();
let identical = 0, differ = [];
for (const f of a) {
  const ba = readFileSync(path.join(dir('bakeoff'), f));
  const bb = readFileSync(path.join(dir('bakeon'), f));
  if (ba.equals(bb)) identical++; else differ.push(`${f} (${ba.length} vs ${bb.length} bytes)`);
}
console.log(`bake-control: ${identical}/${a.length} captures byte-identical; differing: ${differ.join(', ') || 'none'}`);
