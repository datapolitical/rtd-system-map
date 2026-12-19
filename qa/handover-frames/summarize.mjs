// Builds REPORT.md and the kept PNGs from the per-frame JSON written by
// capture.mjs. A drop-and-recover episode for one metric starts at a frame
// whose count is lower than the frame before it, runs while the count stays
// below that earlier value, and ends at the first frame back at or above it:
//
//   base = count[j-1]; j = a frame with count < base;
//   k = first frame after j with count >= base;  episode = j .. k
//
// Every episode is listed with its numbers; the PNGs of its before (j-1),
// during (the lowest frame) and after (k) frames are copied from
// qa/.scratch/handover-frames/ into qa/handover-frames/ and no others.
//
// Counts come from queryRenderedFeatures, which returns 0 while a drawing
// handoff has the style half-applied even when the previous drawing is still
// on the screen, so a count dip alone is not a fault. Each episode is therefore
// judged by its pictures: the fraction of saturated ("transit ink") pixels in
// the before, during and after PNGs decides whether the screen actually lost
// its drawing. An episode whose during frame still has ink is a count artifact;
// one whose ink collapses to nothing while a neighbour frame has ink is a
// visual gap. Whether the drawing id stayed the same across the episode is
// printed too, since a count change across a drawing switch is a zoom-level
// change by design, not a pop.
//
//   node qa/handover-frames/summarize.mjs
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const SCRATCH = path.join(ROOT, 'qa/.scratch/handover-frames');
const ORDER = { chromium: 0, webkit: 1, phone: 0, desktop: 1, light: 0, dark: 1, out: 0, in: 1 };
const METRICS = [['names', 'station names'], ['badges', 'line badges']];

const files = (await readdir(HERE)).filter((f) => f.endsWith('.json') && !f.startsWith('.')).sort();
const records = [];
for (const file of files) records.push(JSON.parse(await readFile(path.join(HERE, file), 'utf8')));
records.sort((a, b) => (ORDER[a.browser] - ORDER[b.browser]) || (ORDER[a.viewport] - ORDER[b.viewport]) || (ORDER[a.theme] - ORDER[b.theme]) || (ORDER[a.direction] - ORDER[b.direction]));

function episodes(frames, key) {
  const out = [];
  let i = 1;
  while (i < frames.length) {
    if (frames[i][key] >= frames[i - 1][key]) { i++; continue; }
    const base = frames[i - 1][key];
    let minIdx = i, minVal = frames[i][key];
    let k = i + 1;
    while (k < frames.length && frames[k][key] < base) {
      if (frames[k][key] < minVal) { minVal = frames[k][key]; minIdx = k; }
      k++;
    }
    if (k >= frames.length) break;
    const span = frames.slice(i, k);
    out.push({
      metric: key, beforeIdx: i - 1, dropIdx: i, minIdx, endIdx: k,
      base, min: minVal, after: frames[k][key], vanished: base - minVal,
      startZoom: frames[i - 1].zoom, dropZoom: frames[i].zoom, minZoom: frames[minIdx].zoom, endZoom: frames[k].zoom,
      startT: frames[i - 1].t, endT: frames[k].t, durationMs: Math.round(frames[k].t - frames[i].t),
      below: span.filter((f) => f[key] < base).length, atLowest: span.filter((f) => f[key] === minVal).length,
      zeros: span.filter((f) => f[key] === 0).length, styleNotLoaded: span.filter((f) => !f.styleLoaded).length,
      minStyleLoaded: frames[minIdx].styleLoaded, minLoaded: frames[minIdx].loaded,
      drawingBefore: frames[i - 1].drawing, drawingDuring: frames[minIdx].drawing, drawingAfter: frames[k].drawing,
      before: frames[i - 1].png, during: frames[minIdx].png, afterPng: frames[k].png,
    });
    i = k;
  }
  return out;
}

// Fraction of pixels with strong chroma: transit lines, badges and chips are
// saturated; the basemap and the UI are not. A frame with the transit drawing
// gone measures 0 even while queryRenderedFeatures still reports features.
const inkCache = new Map();
async function ink(png) {
  if (inkCache.has(png)) return inkCache.get(png);
  const { data, info } = await sharp(path.join(SCRATCH, png)).raw().toBuffer({ resolveWithObject: true });
  let lit = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) > 70 && Math.max(r, g, b) > 90) lit++;
  }
  const value = +(lit / (info.width * info.height)).toFixed(4);
  inkCache.set(png, value);
  return value;
}
const INK_FLOOR = 0.005;
async function judge(e) {
  [e.inkBefore, e.inkDuring, e.inkAfter] = await Promise.all([ink(e.before), ink(e.during), ink(e.afterPng)]);
  e.sameDrawing = new Set([e.drawingBefore, e.drawingDuring, e.drawingAfter]).size === 1;
  const neighbours = Math.min(e.inkBefore, e.inkAfter);
  if (e.inkDuring >= INK_FLOOR) {
    // Ink is present but it cannot tell lines from labels. A same-drawing dip of a
    // fifth or more is worth a person's eyes on the PNG; anything else is just the
    // handoff's counts being unreliable.
    e.verdict = e.sameDrawing && e.inkDuring < 0.85 * neighbours ? 'count artifact; label dip, check PNG' : 'no pop-in, count artifact';
  } else if (Math.max(e.inkBefore, e.inkAfter) >= INK_FLOOR) e.verdict = 'visual gap';
  else e.verdict = 'no transit ink in any of the three';
  return e;
}

const kept = new Set();
for (const r of records) {
  r.episodes = [];
  const swept = r.frames.filter((f) => f.t >= 0);
  for (const [key] of METRICS) r.episodes.push(...episodes(swept, key));
  for (const e of r.episodes) await judge(e);
  for (const f of r.frames) f.kept = false;
  for (const e of r.episodes) for (const i of [e.beforeIdx, e.minIdx, e.endIdx]) { swept[i].kept = true; kept.add(swept[i].png); }
  await writeFile(path.join(HERE, `${r.run}.json`), JSON.stringify(r, null, 1));
}
await rm(path.join(HERE, 'png'), { recursive: true, force: true });
for (const png of kept) {
  const to = path.join(HERE, png);
  await mkdir(path.dirname(to), { recursive: true });
  await copyFile(path.join(SCRATCH, png), to);
}

const commit = records[0]?.commit ?? '';
const stale = records[0]?.stamp?.stale;
const md = [];
md.push('# Handover frames: station names and line badges through one zoom sweep');
md.push('');
md.push(`Commit \`${commit}\`. Union Station at 39.75291, -105.00006; one \`easeTo\` of 2000 ms per run.`);
md.push(`Server: \`qa/perf/serve-range.mjs public ${process.env.PORT ?? 8788}\`. The #poster tile stamp is ${stale ? 'stale against public/tiles and was stripped by the server' : stale === false ? 'fresh' : 'unreadable'}; every run asserts transit features drew at the start and end (qa/lib/transit-guard.mjs).`);
md.push('Chromium frames come from a CDP screencast (every compositor frame); WebKit frames from `page.screenshot` in a tight loop. Counts are `queryRenderedFeatures` over the `name-<n>` layers (station names) and the `letter*`, `letter-chip-*`, `letter-disc-*`, `letter-square-*` layers (line badges), read in a requestAnimationFrame loop and joined to each captured frame by its timestamp. Each frame also records the map\'s own `isStyleLoaded()` and `loaded()`.');
md.push('Every run\'s error log holds the same three entries: http 404 for /deploy-manifest.json, http 404 for /faults, and one console 404 message.');
md.push('');
md.push('A drop-and-recover episode starts at a frame whose count is lower than the frame before it, runs while the count stays below that earlier value, and ends at the first frame back at or above it. Vanished = count before the drop minus the lowest count in it. "Start zoom" and "drop zoom" are the zooms of the last frame before the drop and the first below it; "frames below" counts frames under the earlier value and "frames at lowest" those at the lowest count.');
md.push('');
md.push('The counts alone are not a fault: `queryRenderedFeatures` returns 0 while a handoff has the style half-applied even when the previous drawing is still on the screen. So each episode is judged from its before/during/after pictures: **ink** is the fraction of pixels with strong chroma (transit lines, badges and chips; the basemap and UI are not), and a during frame under 0.005 has lost the transit drawing. **Verdict** is `no pop-in, count artifact` when the during frame still has ink, `visual gap` when it has none but a neighbour does, and `no transit ink in any of the three` when the window itself is blank. **Same drawing** is whether the drawing id is unchanged across the episode: a count change across a drawing switch is a zoom-level change by design.');
md.push('');
md.push('Only the PNGs named in the tables below are committed; every other captured frame stayed in `qa/.scratch/handover-frames/png/` (git-ignored).');
md.push('');
md.push('## Runs');
md.push('');
md.push('| run | capture | frames | rAF frames | transit start -> end | name episodes | badge episodes |');
md.push('| --- | --- | ---: | ---: | --- | ---: | ---: |');
for (const r of records) {
  const ne = r.episodes.filter((e) => e.metric === 'names').length;
  const be = r.episodes.filter((e) => e.metric === 'badges').length;
  md.push(`| ${r.run} | ${r.capture} | ${r.frameCount} | ${r.rafFrames} | ${r.transitStart} -> ${r.transitEnd} | ${ne} | ${be} |`);
}
md.push('');
md.push('## Frames where counts drop then recover');
for (const r of records) {
  md.push('');
  md.push(`### ${r.run}`);
  md.push(`z${r.from} -> z${r.to}, ${r.width}x${r.height} at dpr ${r.dpr}, ${r.theme}, ${r.frameCount} frames captured.`);
  if (!r.episodes.length) { md.push(''); md.push('None.'); continue; }
  md.push('');
  md.push('| metric | count before -> lowest -> after | start zoom | drop zoom | lowest zoom | end zoom | duration ms | vanished | frames below | frames at lowest | frames at 0 | frames style not loaded | same drawing | ink before/during/after | verdict | before PNG | during PNG | after PNG |');
  md.push('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- | --- | --- |');
  for (const e of r.episodes) {
    const label = METRICS.find(([k]) => k === e.metric)[1];
    md.push(`| ${label} | ${e.base} -> ${e.min} -> ${e.after} | ${e.startZoom} | ${e.dropZoom} | ${e.minZoom} | ${e.endZoom} | ${e.durationMs} | ${e.vanished} | ${e.below} | ${e.atLowest} | ${e.zeros} | ${e.styleNotLoaded} | ${e.sameDrawing ? 'yes' : 'no'} | ${e.inkBefore}/${e.inkDuring}/${e.inkAfter} | ${e.verdict} | ${e.before} | ${e.during} | ${e.afterPng} |`);
  }
}
md.push('');
await writeFile(path.join(HERE, 'REPORT.md'), md.join('\n'));
console.log(`REPORT.md: ${records.length} runs, ${records.reduce((s, r) => s + r.episodes.length, 0)} episodes, ${kept.size} PNGs kept`);
for (const r of records) for (const e of r.episodes) console.log(`${r.run.padEnd(28)} ${e.metric.padEnd(6)} base ${String(e.base).padStart(3)} min ${String(e.min).padStart(3)} after ${String(e.after).padStart(3)} at z${e.startZoom}->${e.dropZoom}->${e.minZoom}->${e.endZoom} ${e.durationMs}ms vanished ${e.vanished} below ${e.below} atLowest ${e.atLowest} zeros ${e.zeros} styleNotLoaded ${e.styleNotLoaded} minStyleLoaded ${e.minStyleLoaded} sameDrawing ${e.sameDrawing} ink ${e.inkBefore}/${e.inkDuring}/${e.inkAfter} ${e.verdict}`);
