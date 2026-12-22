// Builds qa/label-size/REPORT.md from the records measure.mjs wrote.
//
//   node qa/label-size/report.mjs
//
// Nothing here opens a browser: it only aggregates the evaluated style sizes
// and the glyph heights measured in the captures.
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { KINDS, PLACES, ZOOMS, kindOf } from './kinds.mjs';

const HERE = import.meta.dirname;
const records = readdirSync(path.join(HERE, 'records')).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(path.join(HERE, 'records', f), 'utf8')))
  .sort((a, b) => a.theme.localeCompare(b.theme) || a.place.localeCompare(b.place) || a.zoom - b.zoom);
const commit = (() => { try { return execSync('git rev-parse HEAD', { cwd: path.join(HERE, '..', '..') }).toString().trim(); } catch { return 'unknown'; } })();

const KIND_NAMES = [...KINDS.map(([k]) => k), 'other'];
const views = (zoom) => records.filter((r) => r.zoom === zoom);

// The smallest size of a kind at a zoom, over both themes and all places.
// `drawn` counts only layers with a feature in the view; a layer present but
// with nothing in view is kept apart.
function smallest(kind, zoom) {
  let best = null;
  for (const r of views(zoom)) {
    for (const row of r.rows) {
      if (kindOf(row.id) !== kind) continue;
      const sizes = row.sizes;
      if (!sizes.length) continue;
      const size = sizes[0];
      const steady = row.steady?.[0] ?? null;
      const cand = { size, steady, layer: row.id, place: r.place, theme: r.theme, features: row.features };
      if (!best || cand.size < best.size || (cand.size === best.size && cand.features > best.features)) best = cand;
    }
  }
  return best;
}

const px = (n) => (n == null ? '-' : `${Math.round(n * 100) / 100}`);
const today = new Date().toLocaleDateString('en-CA');

// Every layer/zoom whose evaluated size is under 11, drawn or not, grouped by
// kind and zoom: size -> the layers set at that size.
const under = new Map();
for (const r of records) {
  for (const row of r.rows) {
    const kind = kindOf(row.id);
    for (const size of row.sizes) {
      if (size >= 11) continue;
      const key = `${kind}|${r.zoom}`;
      if (!under.has(key)) under.set(key, new Map());
      const bySize = under.get(key);
      if (!bySize.has(size)) bySize.set(size, new Set());
      bySize.get(size).add(row.id);
    }
  }
}

// Glyph samples, one per kind per view where a clean box was measured.
const samples = records.flatMap((r) => r.samples.map((s) => ({ ...s, theme: r.theme, place: r.place, zoom: r.zoom })));
const byKind = new Map();
for (const s of samples) {
  if (!byKind.has(s.kind)) byKind.set(s.kind, []);
  byKind.get(s.kind).push(s);
}

const lines = [];
const out = (s = '') => lines.push(s);
out('# Smallest map text on a phone (#1140)');
out();
out(`Measured ${today} on \`${commit.slice(0, 12)}\`, a locally served build of the current map.`);
out('A phone profile: 390 x 844 CSS px, device scale 3, Chromium (Playwright), both themes.');
out('Places: ' + Object.entries(PLACES).map(([k, p]) => `**${k}** - ${p.what}`).join('; ') + `. Zooms ${ZOOMS.join(', ')}.`);
out();
out('**In short:** the smallest rider-facing text on the phone is a stop letter at 6 px (z16), an express shield at 7 px, a line letter held beside a station name at 8.2 to 10.5 px, and a bus route list at 9.25 px (z13). Station names (apart from the half-zoom fade at a drawing\'s own zoom), line letters on their discs, landmark names and vehicle labels are at or above 11 px; place names, hall names, stop letters and shields are not. Water names are at the size DESIGN.md names for them. Sizes are the same in both themes.');
out();
out('## What was measured');
out();
out('- **text-size**: every active, visible symbol layer with a text field, its `text-size` evaluated from the style at that zoom (its own expressions, the map\'s own evaluator), once per feature in view so a feature-dependent size is caught. Keep-off marks (invisible text that only reserves room) are left out.');
out('- **steady**: the same expression half a zoom further in. A label introduced at a drawing\'s own zoom is drawn at three quarters of its size and grows over the next half zoom (`smoothLayer` in `public/js/sheets/style.js`); at z11, z13, z15 and z16 exactly, that fade is at its smallest.');
out('- **glyph height**: measured in the capture itself. Each view is captured, then the same frame with every text\'s `text-opacity` set to 0 (opacity does not change placement), and the two are diffed inside the sampled label\'s placed box. The ink height is the changed rows, in CSS px, with a strong threshold that leaves out most of the halo.');
out();
out('The full per-layer data is in `records/` (one JSON per view), the pictures in `captures/`.');
out();
out('## Smallest per label kind');
out();
out('Each cell is the smallest size found in any of the three places, either theme, with its layer. A value in parentheses is the steady size when it differs (the fade); `*` marks a layer that had no feature in that view (it can still draw elsewhere at that zoom).');
out();
out(`| label kind | ${ZOOMS.map((z) => `z${z}`).join(' | ')} |`);
out(`|---|${ZOOMS.map(() => '---').join('|')}|`);
for (const kind of KIND_NAMES) {
  const cells = ZOOMS.map((zoom) => {
    const b = smallest(kind, zoom);
    if (!b) return '-';
    const fade = b.steady != null && Math.abs(b.steady - b.size) > 0.01 ? ` (${px(b.steady)} steady)` : '';
    return `**${px(b.size)}** ${b.layer}${fade}${b.features ? '' : ' *'}`;
  });
  out(`| ${kind} | ${cells.join(' | ')} |`);
}
out();
out('## Rendered glyph height, sampled from the captures');
out();
out('The ink height of one clean label per kind per view, where a clean one was placed and measured. Cap height plus any descender, so a ratio near 0.7 to 1.0 of the text size is expected; a two-line or overlapped label was rejected rather than measured. A label placed along a line is turned with the street, so its axis-aligned box can be taller than its type; the ratio is a sanity check that the style size is the drawn size, not a cap-height measure.');
out();
out('| kind | samples | text sizes (px) | ink heights (px) | median height / size |');
out('|---|---|---|---|---|');
for (const kind of KIND_NAMES) {
  const list = byKind.get(kind) ?? [];
  if (!list.length) continue;
  const ratios = list.map((s) => s.ratio).sort((a, b) => a - b);
  const median = ratios[Math.floor(ratios.length / 2)];
  out(`| ${kind} | ${list.length} | ${[...new Set(list.map((s) => px(s.size)))].join(', ')} | ${[...new Set(list.map((s) => px(s.strongHeight)))].join(', ')} | ${px(median)} |`);
}
out();
out('Examples (smallest size first):');
out();
out('| view | kind | layer | text | text-size | ink height | height / size |');
out('|---|---|---|---|---|---|---|');
for (const s of [...samples].sort((a, b) => a.size - b.size || a.kind.localeCompare(b.kind)).slice(0, 24)) {
  out(`| ${s.theme} ${s.place} z${s.zoom} | ${s.kind} | ${s.layer} | ${s.text ?? ''} | ${px(s.size)} | ${px(s.strongHeight)} | ${px(s.ratio)} |`);
}
out();
out('## Under 11 px');
out();
out('Every layer seen under 11 px, by the smallest size it was evaluated at; a size lists the layers carrying it (the picked-route and homeless variants are the same type as their base layer).');
out();
if (!under.size) out('None.');
for (const kind of KIND_NAMES) {
  const rows = ZOOMS.filter((z) => under.has(`${kind}|${z}`));
  if (!rows.length) continue;
  out(`### ${kind}`);
  out();
  for (const zoom of rows) {
    const bySize = under.get(`${kind}|${zoom}`);
    const parts = [...bySize.entries()].sort((a, b) => a[0] - b[0]).map(([size, layers]) => {
      const list = [...layers].sort();
      const shown = list.slice(0, 4).join('`, `');
      return `**${px(size)} px** \`${shown}\`${list.length > 4 ? ` and ${list.length - 4} more` : ''}`;
    });
    out(`- z${zoom}: ${parts.join('; ')}`);
  }
  out();
}
out('## Theme');
out();
const themeDiff = [];
for (const place of Object.keys(PLACES)) for (const zoom of ZOOMS) {
  const [l, d] = [records.find((r) => r.theme === 'light' && r.place === place && r.zoom === zoom), records.find((r) => r.theme === 'dark' && r.place === place && r.zoom === zoom)];
  if (!l || !d) continue;
  const dm = new Map(d.rows.map((r) => [r.id, JSON.stringify(r.sizes)]));
  for (const r of l.rows) if (dm.has(r.id) && dm.get(r.id) !== JSON.stringify(r.sizes)) themeDiff.push(`${place} z${zoom}: ${r.id} light ${JSON.stringify(r.sizes)} dark ${dm.get(r.id)}`);
}
out(themeDiff.length ? `Text sizes differ between themes in ${themeDiff.length} place(s): ${themeDiff.join('; ')}` : 'Every layer that draws in both themes has the same text size in light and dark. The two themes differ in ink and placement, not in type size.');
out();
out('## What is not measured here');
out();
out('- **Vehicle labels** are not symbol text: a vehicle\'s route is drawn into its capsule icon (`public/js/live-markers.js`, `LIVE_TEXT` = 12 px for bus and rail; Go\'s `MARKER_TEXT` is 12 too). They are above 11 px. Live was off in these captures, so no vehicle appears in them; no glyph height was sampled from the map.');
out('- **The Live alert tag** (the route on an alert badge) is 9 px at z11 and 10.5 at z13, 11 from z14 (`public/js/live.js`). It only draws with Live on and an alert present, so it is not in these captures.');
out('- A route being picked changes which layers draw (`picked-number`, `route-ends`); these captures are the plain map.');
out();
out('## Disposition');
out();
out('What is at or above 11 px, and what is not:');
out();
out('- **Station names**: 12.25 to 14.5 from z13; at z11 the smallest is 8.63 for half a zoom only, because a name introduced at that drawing is drawn at 75% and grows to 11.5 by z11.5. No steady value under 11.');
out('- **Line letters**: 11.08 at z11 and larger after. **Landmark names**: 11.5. **Vehicle labels**: 12 (the capsule icon).');
out('- **Street names**: not drawn before z14; 12 at z15 and 13 at z16, inside the 12 to 14 px DESIGN.md names for street level.');
out('- **Water names**: 9.5 at z11 to 10.5 at z15, 11 at z16. DESIGN.md\'s 2026-12-15 river-names decision names 9.5 px growing to 11 by zoom 16, so they are at the size DESIGN.md names, not under it. Raising them means changing that decision first.');
out('- **Route numbers**: 9.25 at z13, 10.75 at z15 (11.13 steady), 11.5 at z16.');
out('- **Place names**: 10.25 to 10.5 at every zoom.');
out('- **Letter chips** (the line letter held beside a station name): 8.24 at z11 to 10.51 at z16.');
out('- **Station hall names**: 9.5 at every zoom.');
out('- **Stop letters**: 8.5 at z15, 6 at z16 (the letter in a stop\'s badge).');
out('- **Highway shields**: 9 at z11 (the freeway layer only exists on the overview drawings). **Express shields**: 7 at every zoom.');
out();
out('The under-11 labels are not one-line changes: a route list\'s or a stop letter\'s type is paired with geometry in both the build (`SIZES` in `scripts/lib/sheets.mjs`: `busLabelSize`, `hallLetter`, `letterDisc`, the group badge) and the page (`NUMBER_SIZE`, `NAME_SIZE`, `LETTER_CHIP`, `GROUP` in `public/js/sheets/style.js`), so raising it widens every label and can drop lists the map can no longer place. That is a tradeoff for Chris: bigger type against fewer labels. The numbers he needs are in the table above (how much each kind must grow: x1.19 for z13 route numbers, x1.34 for letter chips at z11, x1.83 for stop letters at z16, x1.57 for express shields).');
out();
out('A size fix must also keep `npm run check:plan` clean. On this build it already exits 1: the plan is whole (0 overlapping label pairs) but one zoom change is carried without a recorded reason (a `gave-way` between drawings). That is the baseline, not something this measurement changed; a fix must not add to it.');
out();
out('No size was changed in this branch: each candidate changes how much the map can say, which is the product call the issue leaves open. Since this job cannot file GitHub issues, the follow-up issue is drafted here, ready to open:');
out();
out('```markdown');
out('Title: Readable: raise the map text under 11 CSS px on a phone (#1140 follow-up)');
out();
out('`#1140` measured every rider-facing label at 390x844, device scale 3, z11/13/15/16,');
out('downtown, a dense bus area and a suburb, both themes (qa/label-size/REPORT.md has the');
out('table and 24 captures). These are under 11 CSS px after the drawing fade finishes:');
out();
out('| label | smallest | where |');
out('|---|---|---|');
out('| route numbers | 9.25 px | z13 (10.75 at z15) |');
out('| place names | 10.25 px | z13, z15 (10.5 at z11, z16) |');
out('| letter chips | 8.24 px | z11 (8.95 z13, 9.94 z15, 10.51 z16) |');
out('| station hall names | 9.5 px | every zoom |');
out('| stop letters | 8.5 px | z15 (6 px at z16) |');
out('| express shields | 7 px | every zoom |');
out('| highway shields | 9 px | z11 only |');
out();
out('Water names (9.5 to 10.5 before z16) are at the size DESIGN.md names for water');
out('(9.5 growing to 11 by z16, decision 2026-12-15-242), not under it.');
out();
out('Done when: each row is at least 11 CSS px on a phone (or DESIGN.md\'s named size),');
out('with before/after captures and a clean `check:plan`, or Chris decides its size stands.');
out('```');
out();
out('## Reproduce');
out();
out('```sh');
out('PORT=8792 LIVE_PORT=8793 npm run dev   # the site on 8792');
out('node qa/label-size/measure.mjs        # captures + records (about 6 minutes)');
out('node qa/label-size/report.mjs         # this report');
out('```');
out();
out('## Captures');
out();
for (const theme of ['light', 'dark']) {
  out(`### ${theme}`);
  out();
  for (const place of Object.keys(PLACES)) out(`- ${place}: ` + ZOOMS.map((z) => `[z${z}](captures/${theme}/${place}-z${z}.png)`).join(', '));
  out();
}
writeFileSync(path.join(HERE, 'REPORT.md'), lines.join('\n'));
console.log(`wrote ${path.join(HERE, 'REPORT.md')}: ${records.length} views, ${samples.length} glyph samples, ${under.size} kind/zoom groups under 11`);
