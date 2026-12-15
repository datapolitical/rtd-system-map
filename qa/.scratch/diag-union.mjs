import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { drawSheet, sheetAt } from '../../scripts/lib/sheets.mjs';
import { DRAWINGS } from '../../public/js/sheets/style.js';
const dir = 'public/data';
const read = async (n) => JSON.parse(await readFile(path.join(dir, `${n}.geojson`), 'utf8'));
const data = { routes: await read('routes'), stations: await read('stations'), streets: await read('streets'), terminals: await read('terminals').catch(()=>null), stops: await read('stops').catch(()=>null) };
let prior=null;
for (const {zoom} of DRAWINGS) {
  const sheet = sheetAt(zoom);
  const drawn = drawSheet(data, sheet, { continuous:true, wider:prior, wantLabelOptions:true });
  for (const n of drawn.nameOptions ?? []) {
    if (!String(n.key).startsWith('89 ')) continue;
    const opts = n.options.map(o=>`${o.anchor}:r${o.railHits}h${o.hits}c${o.chipHits}s${Math.round(o.score)}d${Math.round(o.dist)}`).join(' ');
    console.log(`z${sheet.zoom} sheet${sheet.id} key=${n.key} side=${n.side} ${n.sideWhy??''}\n  ${opts}`);
  }
  prior={zoom:sheet.zoom, features:drawn.features};
}
