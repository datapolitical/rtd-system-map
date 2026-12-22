// The findings list: what the nightly run found, kept night to night in one JSON file (the store), outside the repository.
//
//   node qa/screen/findings-list.mjs --input nightly.json --store FILE [--out DIR] [--weekly] [--dry-run]
//   node qa/screen/findings-list.mjs --store FILE --quiet KEY --reason TEXT      (KEY: a group's id or full key)
//   node qa/screen/findings-list.mjs --store FILE --list
//
// There is no GitHub here and no network. The planning is the nightly's: each fault group has a stable key.
//   - A new group (not in the store, not in the baseline): reported, at most `maxNew` a night, worst first, in new.md,
//     each complete. The rest of the new groups, and every group the baseline already holds, go in the standing list.
//   - A group still there: no change unless its count or worst measure moved by the margin (nightly-config.mjs).
//   - A group gone: noted the first night; closed when it is gone two nights running; back after that, it is new again.
//   - A quiet group (--quiet) is never reported again, whatever it does.
// Each run writes new.md, standing.md and changes.json beside the input (or in --out) and prints one line:
// "N new, N gone, N standing". --dry-run writes the three files but not the store. --weekly: the input is the weekly
// model run's (weekly-groups.mjs): model faults only, no standing list, and only groups of family "model" can go gone.
// The text is about the map only: groups, places, measures, decisions, the night and the picture's file name.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NIGHTLY } from './nightly-config.mjs';
import { rateText } from './lib/triage.mjs';

/** Plain words for a kind. Anything not here is its own name with the dashes taken out. */
export const WORDS = {
  'truth-feed': 'RTD\'s feed is not usable', 'truth-line': 'A line in RTD\'s feed is not drawn', 'truth-station': 'A station differs from RTD\'s feed', 'truth-order': 'Stations in the wrong order on a line',
  'truth-drawn': 'A drawn thing the feed does not have', 'truth-bus': 'A bus route differs from RTD\'s feed', 'truth-colour': 'A line colour differs from RTD\'s',
  'colour-ground': 'Line colour too weak against the ground', 'colour-close': 'Two lines too close in colour', 'feed-doubt': 'RTD\'s feed looks wrong',
  'shape-direction': 'A bus line runs off the direction of its street', 'shape-join': 'A bus line breaks where streets join', 'shape-jump': 'A line jumps sideways', 'shape-kept': 'A line kept at a zoom where it should be simpler',
  'shape-loop': 'A line makes a loop it should not', 'shape-off': 'A bus line drawn off its street', 'shape-rail': 'A rail line off its track', 'shape-side': 'Lines on the wrong sides of shared track',
  'relation-crossing': 'Lines cross where they should not', 'relation-position': 'Lines out of order on shared track', 'bundle-flip': 'A bundle of lines flips order', 'bundle-join': 'A bundle of lines joins badly',
  'transfer-false': 'A transfer shown where there is none', 'spacing-off': 'Lines unevenly spaced', 'steady-presence': 'A mark comes and goes between drawings', 'steady-style': 'A line changes style between drawings',
  'label-covered': 'A name covered', 'label-cut': 'A name cut off', 'label-faint': 'A name too faint to read', 'label-far': 'A name too far from its station', 'label-overlap': 'Names overlap',
  'label-under-control': 'A name under a control', 'name-missing': 'A station name missing', 'names-uneven': 'Station names unevenly shown', 'line-gap': 'A gap in a line', 'line-wobble': 'A line wobbles',
  'mark-covered': 'A station mark covered', 'mark-off-line': 'A station mark off its line', 'end-detached': 'A line end apart from its station', 'chrome-covers': 'A control covers the map',
  'control-unnamed': 'A control without a name', 'thumb-reach': 'A control out of thumb reach', 'trace-wrong': 'A route traced wrongly', 'chrome-faint': 'A control too faint',
  'critique-fix': 'A reader of the map finds a problem', 'trace-wrong': 'A rider reads the journey wrongly',
  'number-rotated': 'A bus number turned', 'number-sparse': 'Too few bus numbers shown', 'arrival-differs': 'The map differs by how it was reached', 'clutter-jump': 'Clutter jumps between zooms',
  'gap-thin': 'A gap between lines too thin', 'ink-thin': 'A line too thin', 'key-mismatch': 'The key does not match the map', 'select-fit': 'A picked route does not fit the screen', 'target-small': 'A tap target too small',
};
const words = (kind) => WORDS[kind] ?? String(kind).replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
const where = (g) => (/^-?\d+\.\d+,-?\d+\.\d+$/.test(g.target ?? '') ? `near ${g.target}` : String(g.target ?? '').replace(/#\d+$/, ''));
export const titleOf = (g) => `${words(g.kind)}: ${where(g)}`.slice(0, 120);
const kv = (o) => Object.entries(o ?? {}).filter(([, v]) => typeof v !== 'object').map(([k, v]) => `${k} ${typeof v === 'number' ? Math.round(v * 1000) / 1000 : v}`).join(', ');

const dayOf = (iso) => String(iso ?? '').slice(0, 10);

function decisionLine(g) {
  const d = g.decision ?? {};
  if (d.outcome === 'breaks' && d.cite) return `Decision it breaks: ${d.cite}`;
  if (d.decisions?.length) return `Decisions that bear on it: ${d.decisions.join('; ')}.`;
  return 'No decision covers this.';
}

/** The complete text of one group: what, where, the worst instance against its threshold, how many places, the decision, the picture. */
export function textOf(g, nightly) {
  const w = g.worst ?? {}, v = w.view ?? {};
  const at = [w.drawing != null ? `drawing ${w.drawing}` : null, w.theme ? `${w.theme} theme` : null, v.zoom != null ? `zoom ${v.zoom}` : null].filter(Boolean).join(', ');
  const origin = (nightly.run?.site ?? '').replace(/\/$/, '');
  const link = w.link ? (w.link.startsWith('/') ? `${origin}${w.link}` : w.link) : null;
  return [
    `${words(g.kind)} at ${where(g)}.`,
    w.text ? w.text : null,
    '',
    `- Worst place: ${at}${link ? ` (${link})` : ''}`,
    `- Measure: ${kv(w.measure) || 'none'}${kv(w.threshold) ? ` against ${kv(w.threshold)}` : ''}`,
    `- It shows in ${g.places} place${g.places === 1 ? '' : 's'}${g.drawings?.length ? `, drawings ${g.drawings.join(', ')}` : ''}${g.themes?.length ? `, ${g.themes.join(' and ')} theme${g.themes.length > 1 ? 's' : ''}` : ''}; ${g.count} instance${g.count === 1 ? '' : 's'}${rateText(g.kind) ? `; this kind: ${rateText(g.kind)}` : ''}.`,
    `- ${g.decision?.cite && (w.text ?? '').includes(g.decision.cite) ? 'Decision: see the sentence above.' : decisionLine(g)}`,
    `- Picture: ${w.crop ? `\`${w.crop}\`` : 'none (no picture for this kind)'}`,
    `- Key: ${g.id} (${g.key})`,
  ].filter((x) => x !== null).join('\n');
}

export const emptyStore = () => ({ version: 1, groups: {} });

/**
 * The place a group was seen: kind, rule, the control over it and the camera (a thousandth of a degree,
 * about 100 m). The target text is not part of it, so one label whose id is read one night and not the next
 * keeps one place, and a quiet entry made under the id-less target still covers the named one.
 */
export function placeOf({ kind, rule, worst }) {
  const v = worst?.view ?? {};
  const lat = Number(v.lat), lon = Number(v.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return `${kind}|${rule ?? '-'}|${worst?.measure?.control ?? '-'}|${lat.toFixed(3)},${lon.toFixed(3)}`;
}

/** A stored entry's place, from its own field or, for a store written before places, from its text. */
export function placeOfEntry(e) {
  if (e.place) return e.place;
  const m = String(e.text ?? '').match(/#[\d.]+\/([-\d.]+)\/([-\d.]+)/);
  if (!m) return null;
  const control = String(e.text ?? '').match(/(?:hidden by|control)\s+(#[\w-]+)/)?.[1] ?? null;
  const rule = String(e.key ?? '').split('|')[1] ?? '-';
  return `${e.kind}|${rule}|${control ?? '-'}|${(+m[1]).toFixed(3)},${(+m[2]).toFixed(3)}`;
}

/**
 * The quiet entry that covers a group in the store, the way one night matches it: the same id, else the same
 * key (when no entry has the id), else the same place and control. Null when no quiet entry does. The nightly
 * pack uses it to mark a group quiet before the findings list applies the store.
 */
export function quietEntry(store, g) {
  const direct = store?.groups?.[g.id];
  if (direct?.state === 'quiet') return direct;
  if (direct?.state === 'open') return null;
  const entries = Object.values(store?.groups ?? {});
  if (!direct && g.key) { const same = entries.find((e) => e.state === 'quiet' && e.key === g.key); if (same) return same; }
  const place = placeOf(g);
  return (place && entries.find((e) => e.state === 'quiet' && placeOfEntry(e) === place)) || null;
}

/**
 * One night. Pure: changes `store` in place and returns what happened. The store holds, per group id: key, kind, family,
 * title, text, state (open, closed, quiet), listed ('new' the night it was reported, then 'standing' when it went on the
 * standing list at once), count, rank, gone, firstSeen, lastSeen, reason.
 */
export function night({ input, store, cfg = NIGHTLY, weekly = false }) {
  const today = dayOf(input.made);
  const failed = new Set(input.summary?.failed ?? []);
  const present = new Set(input.groups.map((g) => g.id));
  const changes = { night: today, new: [], gone: [], closed: [], moved: [], back: [], held: 0, failed: [...failed] };
  const fresh = [];
  const byKey = new Map(), quietPlace = new Map();
  for (const e of Object.values(store.groups)) {
    if (e.key) byKey.set(e.key, e);
    if (e.state === 'quiet') { const p = placeOfEntry(e); if (p && !quietPlace.has(p)) quietPlace.set(p, e); }
  }
  const entry = (g, listed) => ({ id: g.id, key: g.key, kind: g.kind, family: g.family, title: titleOf(g), text: textOf(g, input), state: 'open', listed, count: g.count, rank: g.rank, gone: 0, goneNight: null, firstSeen: today, lastSeen: today, reason: null, place: placeOf(g) });
  for (const g of [...input.groups].sort((a, b) => b.rank - a.rank || a.key.localeCompare(b.key))) {
    let e = store.groups[g.id];
    if (!e && g.key) { const k = byKey.get(g.key); if (k?.state === 'quiet') e = k; } // a quiet entry under another id
    if (e?.state === 'quiet') { e.lastSeen = today; continue; }
    if (e?.state === 'open') {
      const moved = (a, b, margin, step = 0) => Math.abs(a - b) >= Math.max(step, margin * Math.abs(b));
      if (moved(g.count, e.count, cfg.countMargin, cfg.countMinStep) || moved(g.rank, e.rank, cfg.worstMargin, 0.5)) {
        changes.moved.push({ id: e.id, title: e.title, was: { count: e.count, rank: e.rank }, now: { count: g.count, rank: g.rank } });
        Object.assign(e, { count: g.count, rank: g.rank, text: textOf(g, input) }); // the numbers last reported stay until they move by the margin
      }
      if (e.gone > 0) changes.back.push({ id: e.id, title: e.title });
      Object.assign(e, { gone: 0, goneNight: null, lastSeen: today });
      continue;
    }
    // A fresh group at a place (and under the control) already quieted stays quiet, however its target is named.
    const q = weekly ? null : quietPlace.get(placeOf(g));
    if (q) { store.groups[g.id] = { ...entry(g, 'standing'), state: 'quiet', reason: q.reason ?? null, quietNight: q.quietNight ?? today }; continue; }
    if (!weekly && g.baselined) store.groups[g.id] = entry(g, 'standing');
    else fresh.push(g);
  }
  for (const g of fresh.slice(0, cfg.maxNew)) { store.groups[g.id] = entry(g, 'new'); changes.new.push({ id: g.id, title: store.groups[g.id].title }); }
  for (const g of fresh.slice(cfg.maxNew)) { if (weekly) changes.held++; else store.groups[g.id] = entry(g, 'standing'); }

  for (const e of Object.values(store.groups)) {
    if (e.state !== 'open' || present.has(e.id)) continue;
    if (weekly && e.family !== 'model') continue; // the weekly file holds model faults only
    if (failed.has(e.family) || (e.family === 'browser' && failed.has('browser'))) continue; // that check did not run tonight
    if (e.goneNight === today) continue; // already counted tonight
    e.gone += 1; e.goneNight = today;
    if (e.gone >= cfg.goneNights) { e.state = 'closed'; e.closedNight = today; changes.closed.push({ id: e.id, title: e.title, count: e.count }); } else changes.gone.push({ id: e.id, title: e.title });
  }
  const standing = Object.values(store.groups).filter((e) => e.state === 'open' && !changes.new.some((n) => n.id === e.id));
  return { changes, standing, fresh: changes.new.length, goneCount: changes.gone.length + changes.closed.length };
}

/** The coordinator marks a group not a fault. Returns the entry, or null if no group has that id or key. */
export function quiet(store, keyOrId, reason, today = new Date().toISOString().slice(0, 10)) {
  const e = Object.values(store.groups).find((x) => x.id === keyOrId || x.key === keyOrId);
  if (!e) return null;
  Object.assign(e, { state: 'quiet', reason: reason ?? null, quietNight: today, place: placeOfEntry(e) });
  return e;
}

export function newMarkdown(store, changes, input) {
  if (!changes.new.length) return `# New faults, ${changes.night}\n\nNone.\n`;
  return [`# New faults, ${changes.night}`, '', `${changes.new.length} new group${changes.new.length === 1 ? '' : 's'} (at most ${NIGHTLY.maxNew} a night).`, '', ...changes.new.flatMap((n) => [`## ${n.title}`, '', store.groups[n.id].text, ''])].join('\n');
}

export function standingMarkdown(standing, changes) {
  const sorted = [...standing].sort((a, b) => a.kind.localeCompare(b.kind) || b.rank - a.rank || a.key.localeCompare(b.key));
  const out = [`# Standing faults, ${changes.night}`, '', `${sorted.length} open groups with no news tonight. To say one is not a fault: \`--quiet ID --reason TEXT\`.`, ''];
  let last = null;
  for (const e of sorted) {
    if (e.kind !== last) { out.push(`### ${words(e.kind)} (${sorted.filter((x) => x.kind === e.kind).length})${rateText(e.kind) ? ` · ${rateText(e.kind)}` : ''}`); last = e.kind; }
    out.push(`- ${e.title} (${e.count} instance${e.count === 1 ? '' : 's'}; since ${e.firstSeen}; id ${e.id})`);
  }
  return out.join('\n') + '\n';
}

const readStore = async (file) => (existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : emptyStore());
const writeStore = async (file, store) => { await mkdir(path.dirname(file), { recursive: true }); await writeFile(`${file}.tmp`, JSON.stringify(store, null, 1) + '\n'); await rename(`${file}.tmp`, file); };

export async function main(argv) {
  const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const storeFile = arg('--store');
  if (!storeFile) { console.error('--store FILE is required (a path outside the repository)'); return 64; }
  const store = await readStore(storeFile);
  if (argv.includes('--list')) {
    const rows = Object.values(store.groups).sort((a, b) => a.state.localeCompare(b.state) || a.title.localeCompare(b.title));
    for (const e of rows) console.log(`${e.state.padEnd(6)} ${e.id} gone ${e.gone} first ${e.firstSeen} last ${e.lastSeen}  ${e.title}${e.reason ? `  [${e.reason}]` : ''}`);
    console.log(`${rows.length} groups: ${['open', 'closed', 'quiet'].map((s) => `${rows.filter((e) => e.state === s).length} ${s}`).join(', ')}`);
    return 0;
  }
  if (arg('--quiet')) {
    if (!arg('--reason')) { console.error('--quiet needs --reason TEXT'); return 64; }
    const e = quiet(store, arg('--quiet'), arg('--reason'));
    if (!e) { console.error(`no group with that id or key: ${arg('--quiet')}`); return 1; }
    await writeStore(storeFile, store);
    console.log(`quiet: ${e.title}`);
    return 0;
  }
  const inputFile = arg('--input');
  if (!inputFile) { console.error('--input FILE (nightly.json or weekly.json) is required'); return 64; }
  const input = JSON.parse(await readFile(inputFile, 'utf8'));
  const r = night({ input, store, weekly: argv.includes('--weekly') });
  const out = path.resolve(arg('--out') ?? path.dirname(inputFile));
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, 'new.md'), newMarkdown(store, r.changes, input));
  await writeFile(path.join(out, 'standing.md'), standingMarkdown(r.standing, r.changes));
  await writeFile(path.join(out, 'changes.json'), JSON.stringify({ ...r.changes, standing: r.standing.length }, null, 1) + '\n');
  if (!argv.includes('--dry-run')) await writeStore(storeFile, store);
  console.log(`${r.fresh} new, ${r.goneCount} gone, ${r.standing.length} standing${argv.includes('--dry-run') ? ' (dry run: the store is unchanged)' : ''}`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }).catch((e) => { console.error(e.stack ?? e); process.exitCode = 2; });
