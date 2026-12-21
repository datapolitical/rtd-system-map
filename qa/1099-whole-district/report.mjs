// #1099: read the captures into a table and a short report.
//
//   node qa/1099-whole-district/report.mjs [before] [after]
//
// One row per view (the light captures; the dark ones draw the same names) and
// one mark per city or town in view: D drawn, P placed but no pixels, E left off
// at the screen edge, S its name belongs to a station, X outside the district,
// ? another filter. Ranks are the ground's own place rank (lower is bigger).
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const labels = process.argv.slice(2).length ? process.argv.slice(2) : ['before', 'after'];
const VIEW = { phone: [390, 844], desktop: [1280, 800] };
const mark = (r, r0) => {
  const [w, h] = VIEW[r0.viewport];
  if (r.point.x < 0 || r.point.x > w || r.point.y < 0 || r.point.y > h) return 'O';
  if (r.rendered && r.inkPx > 0) return 'D';
  if (r.rendered) return 'P';
  const fail = Object.entries(r.pass).filter(([, v]) => !v).map(([k]) => k);
  if (fail.includes('station-name')) return r.stationNamed ? 'S' : 'N';
  if (fail.includes('district')) return 'X';
  if (fail.includes('screen-edge')) return 'E';
  if (fail.length) return '?';
  return '-';
};
const lines = [];
for (const label of labels) {
  const { results } = JSON.parse(await readFile(path.join(here, label, 'results.json'), 'utf8'));
  lines.push(`\n## ${label}`, '', 'Light captures; dark draws the same names. `D` drawn, `P` placed with no pixels, `E` left off at the screen edge, `S` its name is a drawn station\'s, `N` its name is a station\'s but the station is not drawn, `X` outside the district, `O` off screen.', '');
  for (const r of results.filter((x) => x.theme === 'light')) {
    const rows = [...r.rows].sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
    lines.push(`### ${r.stem} (zoom ${r.zoom.toFixed(2)})`, '', '| rank | class | name | mark |', '| ---: | --- | --- | --- |');
    for (const row of rows) lines.push(`| ${row.rank} | ${row.cls} | ${row.name} | ${mark(row, r)} |`);
    lines.push('');
  }
}
await writeFile(path.join(here, 'table.md'), lines.join('\n') + '\n');
console.log(`wrote ${path.join(here, 'table.md')}`);
