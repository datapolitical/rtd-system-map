// Prepare the reading test's pictures and the batch lists for an engine that is not the CLI (a person or an agent):
// crops of every selected label, an answer-free batch file per ten (ids and picture paths only), and the answer key.
//   node qa/screen/look/read-prep.mjs SELECTION.json OUT_DIR
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { hashSeed, mulberry32, shuffle } from '../grid.mjs';
import { cutLabel } from './read.mjs';

const [sel, out] = process.argv.slice(2);
const items = JSON.parse(await readFile(sel, 'utf8')), rand = mulberry32(hashSeed('read-prep'));
await mkdir(`${out}/crops`, { recursive: true }); await mkdir(`${out}/pics`, { recursive: true });
// a picture's name must not carry the label's text: pics/<id>.png
for (const [i, it] of items.entries()) { it.id = `L${String(i + 1).padStart(3, '0')}`; { const tmp = await cutLabel(it, `${out}/crops`); it.file = resolve(`${out}/pics/${it.id}.png`); await copyFile(tmp, it.file); } }
const clean = items.filter((x) => x.group === 'clean'), spread = items.filter((x) => x.group === 'spread');
const damaged = shuffle(spread.filter((x) => x.coveredPx >= 0.05), rand).slice(0, 60);
for (const x of damaged) x.group2 = 'damaged';
const evalSet = shuffle([...clean, ...damaged], rand);          // 120: the model-choice set, mixed so the order says nothing
const rest = shuffle(spread.filter((x) => !damaged.includes(x)), rand);
const single = shuffle([...clean.slice(0, 10), ...damaged.slice(0, 10)], rand);  // 20 for the one-per-call arm
const slim = (l) => l.map((x) => ({ id: x.id, file: x.file }));
const chunks = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
const files = {};
chunks(evalSet, 10).forEach((c, i) => (files[`eval-${i}`] = slim(c)));
chunks(rest, 10).forEach((c, i) => (files[`rest-${i}`] = slim(c)));
chunks(single, 1).forEach((c, i) => (files[`single-${i}`] = slim(c)));
for (const [k, v] of Object.entries(files)) await writeFile(`${out}/batch-${k}.json`, JSON.stringify(v, null, 1));
await writeFile(`${out}/key.json`, JSON.stringify(items.map((x) => ({ id: x.id, group: x.group, group2: x.group2 ?? null, cls: x.cls, text: x.text, coveredPx: x.coveredPx, covered: x.covered, ink: x.ink, key: x.key, theme: x.theme, view: x.view })), null, 1));
await writeFile(`${out}/sets.json`, JSON.stringify({ eval: evalSet.map((x) => x.id), single: single.map((x) => x.id), rest: rest.map((x) => x.id) }));
console.log(Object.keys(files).length, 'batches;', evalSet.length, 'eval,', rest.length, 'rest,', single.length, 'single');
