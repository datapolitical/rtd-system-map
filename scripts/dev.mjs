import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { devCommand, ports } from './lib/ports.mjs';
import { pmtilesProblems, staleTiles } from './lib/tile-zooms.mjs';
import { prepareServeDir } from './lib/serve-page.mjs';

const live = process.argv[2] === 'live';
const root = path.resolve(import.meta.dirname, '..');
let serveDir = null;
const cleanServeDir = () => { if (serveDir) rmSync(serveDir, { recursive: true, force: true }); };
process.on('exit', cleanServeDir);
// Fresh worktree: public/data is gitignored build output, so the map would
// draw blank bands. Build it first (idempotent; reuses an existing build).
if (!live) {
  const { existsSync } = await import('node:fs');
  if (!existsSync(path.join(root, 'public/data/directory.json'))) {
    console.log('dev: no built data on disk; running scripts/job-prepare.sh first:');
    const prep = spawn('bash', [path.join(root, 'scripts/job-prepare.sh')], { stdio: 'inherit' });
    const code = await new Promise((resolve) => { prep.on('error', () => resolve(1)); prep.on('exit', (c) => resolve(c ?? 1)); });
    if (code !== 0) process.exit(code);
  }
}

// Serving HEAD code over tiles cut by older code blanks whole zoom bands: the
// style advertises zooms the tile folders do not hold (sheet-2 at maxzoom 12
// over z11-only tiles paints no transit at z12.0-12.9, and Pages' SPA fallback
// answers the missing .pbf with index HTML, so nothing 404s to warn anyone).
// Recut from the built drawings first when that mismatch is on disk and the
// data to cut from is here (a few seconds); publish-check catches the same
// thing at deploy, but a dev server must not silently serve a blank band.
if (!live) {
  const { stale, problems } = await staleTiles(path.join(root, 'public/tiles'), path.join(root, 'public/data'));
  if (stale) {
    console.log('dev: tiles on disk do not match drawingTileZooms; recutting with scripts/tiles.mjs first:');
    for (const problem of problems) console.log(`  ${problem}`);
    const code = await new Promise((resolve) => {
      const cut = spawn(process.execPath, [path.join(root, 'scripts/tiles.mjs')], { stdio: 'inherit' });
      cut.on('error', () => resolve(1));
      cut.on('exit', (exitCode) => resolve(exitCode ?? 1));
    });
    if (code !== 0) process.exit(code);
  }
  // The tracked index.html carries the #poster stamp of the last deploy, and
  // the tiles here can be another build (a reused cache, or the recut above).
  // A stamp naming absent archives makes every PMTiles read "wrong magic" and
  // the map draws no transit, so serve a copy with it stripped (the page then
  // reads this build's archives.json). The copy lives under .wrangler/: the
  // tracked page is never edited (#1070). A matching stamp is kept.
  // The host answers any missing file with the front page (200 text/html), so a
  // missing archives.json or archive does not 404: the page gets HTML where JSON
  // or PMTiles bytes belong and draws nothing. Refuse to serve that state.
  const archiveProblems = await pmtilesProblems(path.join(root, 'public/tiles'));
  if (archiveProblems.length) {
    console.error(`dev: cannot serve the map until its tile archives are built:\n  ${archiveProblems.join('\n  ')}`);
    process.exit(1);
  }
  serveDir = path.join(root, '.wrangler/serve');
  await prepareServeDir({
    publicDir: path.join(root, 'public'),
    serveDir,
    tiles: path.join(root, 'public/tiles'),
    label: 'dev',
  });
}

const { args, env } = devCommand(live, process.env, root, serveDir ?? 'public');
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const child = spawn(process.execPath, [wrangler, ...args, ...process.argv.slice(3)], { env, stdio: 'inherit' });
let exited = false, refusing = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('error', (error) => { console.error(error); process.exitCode = 1; });
child.on('exit', (code, signal) => {
  exited = true;
  if (!refusing) process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 143);
});

if (!live) {
  // Pages answers a missing path with the front page at HTTP 200, so an
  // HTML response would look like success to a plain readiness check. Confirm
  // the endpoint itself serves a parseable manifest with archives before
  // leaving the server up; otherwise stop it and refuse.
  const { site } = ports(process.env);
  const url = `http://127.0.0.1:${site}/tiles/archives.json`;
  const deadline = Date.now() + 45_000;
  let ready = false, lastError = null;
  while (!exited && !ready && Date.now() < deadline) {
    try {
      const response = await fetch(url);
      const doc = JSON.parse(await response.text());
      if (!response.ok || !Array.isArray(doc?.archives) || !doc.archives.length) {
        throw new Error(`HTTP ${response.status}, ${doc?.archives?.length ?? 'no'} archives`);
      }
      ready = true;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  if (!ready && !exited) {
    console.error(`dev: refusing to serve: ${url} is not a valid tile manifest (${lastError?.message ?? 'timed out'})`);
    refusing = true;
    child.kill('SIGTERM');
    process.exitCode = 1;
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 3000);
      child.once('exit', () => { clearTimeout(timer); resolve(); });
    });
    if (!exited) child.kill('SIGKILL');
  }
}
