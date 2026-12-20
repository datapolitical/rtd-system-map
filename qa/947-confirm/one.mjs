// One drawing, no wider-drawing prior: what does the name placement choose on its own?
// Run: node qa/947-confirm/one.mjs [zoom] [name-regex]
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { drawSheet, sheetAt } from '../../scripts/lib/sheets.mjs';

const dir = 'public/data';
const read = async (name) => JSON.parse(await readFile(path.join(dir, `${name}.geojson`), 'utf8'));
const data = { routes: await read('routes'), stations: await read('stations'), streets: await read('streets'), terminals: await read('terminals').catch(() => null), stops: await read('stops').catch(() => null), labels: await read('labels').catch(() => null) };
const zoom = Number(process.argv[2] ?? 12);
const re = new RegExp(process.argv[3] ?? 'Ball Arena');
const sheet = sheetAt(zoom);
for (const wider of [null, 'kept']) {
  const out = drawSheet(data, sheet, { continuous: true, wider: wider ? drawSheet(data, sheetAt(zoom - 1), { continuous: true }) : null });
  const lines = out.features.filter((f) => f.properties?.kind === 'station' && f.properties?.shape === 'name' && re.test(f.properties?.name ?? ''))
    .map((f) => `${f.properties.nid} ${f.properties.anchor} ${JSON.stringify(f.properties.text)} under=${f.properties.under ?? ''} alt=${f.properties.alt ?? ''} bx=${f.properties.bx}`);
  console.log(`--- wider=${wider ? 'yes' : 'no'} drawing ${sheet.id} z${sheet.zoom}`);
  console.log([...new Set(lines)].join('\n'));
}
