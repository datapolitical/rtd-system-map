// npm run check:screen -- --url URL --set pins [--engine webkit] [--theme dark] [--out DIR] [--keep] [--only id,id]
// Capture then measure; each view's folder holds rider.png and record.json (A, B, C, K, I only with --keep).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { closeSession, launch, openPage, captureView, saveStyle } from './capture.mjs';
import { measureView } from './measure.mjs';
import { viewsFor } from './grid.mjs';

export function parseArgs(argv) {
  const a = { set: 'pins', engine: 'chromium', keep: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--keep') a.keep = true;
    else if (k === '--software') a.software = true;
    else if (k.startsWith('--')) a[k.slice(2)] = argv[++i];
  }
  return a;
}
const safe = (s) => String(s).replace(/[^A-Za-z0-9._-]+/g, '_');

export async function run(args) {
  if (!args.url) throw new Error('--url is required');
  if (!['chromium', 'webkit'].includes(args.engine)) throw new Error('--engine is chromium or webkit');
  const runId = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13);
  const out = args.out ?? `qa/.scratch/screen/${runId}`;
  const pins = JSON.parse(await readFile(new URL('./pins.json', import.meta.url), 'utf8')).pins;
  let views = viewsFor(args.set, { pins, theme: args.theme, viewport: args.viewport });
  if (args.only) { const ids = args.only.split(','); views = views.filter((v) => ids.some((id) => v.id.includes(id))); }
  if (!views.length) throw new Error('no views');
  await mkdir(out, { recursive: true });
  const browser = await launch(args.engine, { software: args.software });
  const summary = { url: args.url, set: args.set, engine: args.engine, runId, views: [], errors: [] };
  const groups = new Map();
  for (const v of views) { const k = `${v.theme}|${v.viewport}`; groups.set(k, [...(groups.get(k) ?? []), v]); }
  try {
    for (const [k, list] of groups) {
      const [theme, viewport] = k.split('|');
      const session = await openPage(browser, { url: args.url, theme, viewport });
      summary.env = { engine: session.engine, version: session.version, renderer: session.renderer };
      await saveStyle(session, `${out}/style-${theme}.json`);
      for (const view of list) {
        const dir = `${out}/${safe(view.id)}`;
        try {
          const cap = await captureView(session, view, dir);
          const rec = await measureView(dir, { keep: args.keep });
          summary.views.push({ id: view.id, theme, viewport, seconds: cap.seconds, ...rec.summary, drawing: rec.drawing });
          console.log(`${view.id}: ${rec.summary.labels} labels, ${rec.summary.unstable} unstable, ${cap.seconds}s`);
        } catch (e) {
          summary.errors.push({ id: view.id, error: String(e.stack ?? e) });
          console.error(`${view.id}: ${e.message}`);
        }
      }
      summary.pageErrors = session.errors;
      await closeSession(session);
    }
  } finally { await browser.close(); }
  await writeFile(`${out}/summary.json`, JSON.stringify(summary, null, 1));
  if (!summary.views.length) throw new Error('nothing was captured');
  return { out, summary };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run(parseArgs(process.argv.slice(2))).then(({ out, summary }) => {
    console.log(`wrote ${out} (${summary.views.length} views, ${summary.errors.length} errors)`);
    if (summary.errors.length) process.exitCode = 1;
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
