// #331 numeric capture: do shared bus-list and street-name copies hold one place
// across adjacent drawings? Reads the built lettering plan and reports, per kind, how
// many copies stayed within the plan's own move limit (MOVE_PX) between neighbouring
// drawings, with examples. Run after `npm run build:data`; writes captures/dump.json.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { MOVE_PX } from '../../scripts/lib/lettering-plan.mjs';

const plan = JSON.parse(await readFile('public/data/lettering-plan.json', 'utf8'));
const KINDS = ['route-list', 'street-name', 'station-name', 'line-letter'];
const out = { drawings: plan.drawings, movePx: MOVE_PX, kinds: {}, pairs: {} };

for (const kind of KINDS) {
  const rows = [];
  for (const l of plan.labels) {
    if (l.kind !== kind) continue;
    l.stops.forEach((s, i) => {
      if (!i) return;
      rows.push({ id: l.id, text: l.text, from: l.stops[i - 1].zoom, to: s.zoom, moved: s.moved, why: s.why ?? null, at: s.at });
    });
  }
  const moved = rows.map((r) => r.moved);
  out.kinds[kind] = {
    pairs: rows.length,
    held: moved.filter((m) => m <= MOVE_PX).length,
    moved: moved.filter((m) => m > MOVE_PX).length,
    heldShare: rows.length ? Math.round((moved.filter((m) => m <= MOVE_PX).length / rows.length) * 1000) / 10 : null,
    max: moved.length ? Math.max(...moved) : 0,
    examples: rows.filter((r) => r.moved > MOVE_PX).sort((a, b) => b.moved - a.moved).slice(0, 6),
    heldExamples: rows.filter((r) => r.moved <= MOVE_PX && r.moved > 0).slice(0, 4),
  };
  for (const r of rows) {
    const key = `${r.from}->${r.to}`;
    out.pairs[key] ??= {};
    out.pairs[key][kind] ??= { pairs: 0, held: 0 };
    out.pairs[key][kind].pairs++;
    if (r.moved <= MOVE_PX) out.pairs[key][kind].held++;
  }
}

for (const kind of KINDS) {
  const k = out.kinds[kind];
  console.log(`${kind}: ${k.held}/${k.pairs} held within ${MOVE_PX}px (${k.heldShare}%), ${k.moved} moved, max ${k.max.toFixed(1)}`);
}
for (const kind of ['route-list', 'street-name']) {
  console.log(`  ${kind} examples that moved:`);
  for (const e of out.kinds[kind].examples) console.log(`    ${e.id} ${JSON.stringify(e.text)} ${e.from}->${e.to}: ${e.moved.toFixed(1)}px${e.why ? ` (${e.why})` : ''}`);
}
await mkdir('qa/331-shared-copy-snap/captures', { recursive: true });
const outFile = process.argv[2] ?? 'qa/331-shared-copy-snap/captures/dump.json';
await writeFile(outFile, JSON.stringify(out, null, 2));
