// node qa/screen/issues.mjs --nightly nightly.json [--repo OWNER/NAME] [--dry-run] [--summary FILE] [--simulate-after PREV.json]
//
// Turns nightly.json (qa/screen/nightly.mjs) into GitHub issues labelled "found by checks", with `gh`.
//   - Each group's issue carries its key in a hidden marker; the open issue is found by that marker, never by title.
//   - A new group (not in the baseline, not in the standing list) gets its own issue, at most `maxNew` a night; the rest
//     join the one rolling issue "Screen checks: standing faults", which is edited in place. Groups already in the
//     baseline are in the standing list from the start.
//   - A group still there: no comment unless its count or worst measure moved by the margin (nightly-config.mjs).
//   - A group gone: one comment the first night; the issue is closed when it is gone two nights running.
//   - An issue a person closed, or labelled "not a fault", is never reopened or refiled; a standing-list line a person
//     ticked is quiet the same way.
//   - Never the issue text about anything but the map: groups, places, measures, decisions and the run's link.
// --weekly: the file is the weekly model run's (weekly-groups.mjs): model faults only, no standing list, and only issues
// of family "model" can go gone.
// --dry-run reads issues but changes nothing and lists what it would do (--summary writes that list as markdown).
// --simulate-after PREV.json first plays the plan of PREV into an empty in-memory repository, then plans tonight's
// against it: "what would the next night do". Exit 0 unless the run itself broke.
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NIGHTLY } from './nightly-config.mjs';

const STANDING = '<!-- screen-checks-standing -->';
const markerRe = /<!--\s*screen-check ([^>]*?)-->/;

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

const parseMarker = (body) => {
  const m = markerRe.exec(body ?? '');
  if (!m) return null;
  return Object.fromEntries([...m[1].matchAll(/(\w+)=(\S+)/g)].map(([, k, v]) => [k, v]));
};
const markerOf = (o) => `<!-- screen-check ${Object.entries(o).map(([k, v]) => `${k}=${v}`).join(' ')} -->`;
const dayOf = (iso) => String(iso ?? '').slice(0, 10);

function decisionLine(g) {
  const d = g.decision ?? {};
  if (d.outcome === 'breaks' && d.cite) return `Decision it breaks: ${d.cite}`;
  if (d.decisions?.length) return `Decisions that bear on it: ${d.decisions.join('; ')}.`;
  return 'No decision covers this.';
}

export function bodyOf(g, nightly, { gone = 0 } = {}) {
  const w = g.worst ?? {}, v = w.view ?? {};
  const at = [w.drawing != null ? `drawing ${w.drawing}` : null, w.theme ? `${w.theme} theme` : null, v.zoom != null ? `zoom ${v.zoom}` : null].filter(Boolean).join(', ');
  const run = nightly.run?.url;
  const origin = (nightly.run?.site ?? '').replace(/\/$/, '');
  const link = w.link ? (w.link.startsWith('/') ? `${origin}${w.link}` : w.link) : null;
  return [
    `${words(g.kind)} at ${where(g)}.`,
    '',
    `Worst place: ${at}${link ? ` ([open it](${link}))` : ''}.`,
    w.text ? w.text : null,
    `Measure ${kv(w.measure) || 'none'}${kv(w.threshold) ? ` against ${kv(w.threshold)}` : ''}.`,
    '',
    `It shows in ${g.places} place${g.places === 1 ? '' : 's'}${g.drawings?.length ? `, drawings ${g.drawings.join(', ')}` : ''}${g.themes?.length ? `, ${g.themes.join(' and ')} theme${g.themes.length > 1 ? 's' : ''}` : ''}.`,
    g.decision?.cite && (w.text ?? '').includes(g.decision.cite) ? null : decisionLine(g),
    '',
    run ? `Found in [this run](${run}); the picture is in the run's artifact (${run}#artifacts)${w.crop ? `: \`${w.crop}\`` : ''}.` : null,
    '',
    markerOf({ key: g.id, family: g.family, count: g.count, rank: g.rank, gone, night: dayOf(nightly.made) }),
  ].filter((x) => x !== null).join('\n');
}

const standingLine = (g, checked) => `- [${checked ? 'x' : ' '}] ${titleOf(g)} (${g.places} place${g.places === 1 ? '' : 's'}${g.worst?.drawing != null ? `, worst in drawing ${g.worst.drawing}` : ''}) <!-- g:${g.id} -->`;

export function standingBody(groups, nightly, { checked = new Set(), limit = NIGHTLY.bodyLimit } = {}) {
  const head = [
    'Faults the screen checks see every night that have no issue of their own: the ones already known when the nightly run began, and new ones past the night\'s limit.',
    'Edited in place by the nightly run. Tick a line to say it is not a fault: it is then never filed again.',
    nightly.run?.url ? `Last seen in [this run](${nightly.run.url}) (${dayOf(nightly.made)}). ${groups.length} open.` : `${groups.length} open.`,
    '',
  ];
  const sorted = [...groups].sort((a, b) => a.kind.localeCompare(b.kind) || b.rank - a.rank || a.key.localeCompare(b.key));
  const out = [];
  let last = null, size = head.join('\n').length, cut = 0;
  for (const g of sorted) {
    const line = standingLine(g, checked.has(g.id));
    const hdr = g.kind !== last ? [`### ${words(g.kind)} (${sorted.filter((x) => x.kind === g.kind).length})`] : [];
    if (size + line.length + hdr.join('').length + 400 > limit) { cut++; continue; }
    out.push(...hdr, line); last = g.kind; size += line.length + hdr.join('').length + 2;
  }
  return [...head, ...out, ...(cut ? ['', `…and ${cut} more, the least bad, not listed here (the run's nightly.json has them all).`] : []), '', STANDING].join('\n');
}

const checkedHashes = (body) => new Set([...String(body ?? '').matchAll(/- \[x\] .*<!-- g:(\w+) -->/g)].map((m) => m[1]));
const listedHashes = (body) => new Set([...String(body ?? '').matchAll(/<!-- g:(\w+) -->/g)].map((m) => m[1]));

/**
 * The night's plan. Pure: `issues` are `gh issue list` rows ({number,title,body,state,labels}), `nightly` the night's file.
 * Returns { actions, standing }; an action is { type: 'create'|'comment'|'edit'|'close', ... , why }.
 */
export function plan({ nightly, issues, cfg = NIGHTLY, weekly = false }) {
  const actions = [];
  const present = new Map(nightly.groups.map((g) => [g.id, g]));
  const failed = new Set(nightly.summary?.failed ?? []);
  const today = dayOf(nightly.made);
  const labelled = (i, l) => (i.labels ?? []).some((x) => (x.name ?? x) === l);
  const byId = new Map();
  let standingIssue = null, standingAny = null;
  for (const i of [...issues].sort((a, b) => a.number - b.number)) {
    if ((i.body ?? '').includes(STANDING)) { standingAny = i; if (i.state === 'OPEN') standingIssue = i; continue; }
    const m = parseMarker(i.body);
    if (!m?.key) continue;
    const list = byId.get(m.key) ?? [];
    list.push({ ...i, m });
    byId.set(m.key, list);
  }
  const prevBody = (standingIssue ?? standingAny)?.body ?? '';
  const prevListed = listedHashes(prevBody), ticked = checkedHashes(prevBody);
  const quiet = (id) => ticked.has(id) || (byId.get(id) ?? []).some((i) => labelled(i, cfg.quietLabel) || (i.state === 'CLOSED' && i.m.closed !== 'auto'));
  const openFor = (id) => (byId.get(id) ?? []).filter((i) => i.state === 'OPEN').pop() ?? null;

  const standing = [], fresh = [];
  for (const g of [...nightly.groups].sort((a, b) => b.rank - a.rank || a.key.localeCompare(b.key))) {
    if (quiet(g.id)) { if (ticked.has(g.id)) standing.push(g); continue; }
    const open = openFor(g.id);
    if (open) {
      const old = open.m, oc = +old.count || 0, orank = +old.rank || 0;
      const moved = (a, b, margin, step = 0) => Math.abs(a - b) >= Math.max(step, margin * Math.abs(b));
      const comment = moved(g.count, oc, cfg.countMargin, cfg.countMinStep) || moved(g.rank, orank, cfg.worstMargin, 0.5);
      if (comment) actions.push({ type: 'comment', number: open.number, body: `Still there tonight: ${g.count} instance${g.count === 1 ? '' : 's'} in ${g.places} place${g.places === 1 ? '' : 's'} (was ${oc}); worst now ${kv(g.worst.measure) || 'unchanged'} in drawing ${g.worst.drawing ?? '-'} ([run](${nightly.run?.url ?? ''})).`, why: 'count or worst measure moved' });
      // The marker keeps the numbers last reported, so a slow drift still reaches the margin; it is rewritten only with a comment.
      if (comment) actions.push({ type: 'edit', number: open.number, body: bodyOf(g, nightly, { gone: 0 }), why: 'marker updated' });
      else if (+old.gone > 0) actions.push({ type: 'edit', number: open.number, body: (open.body ?? '').replace(markerRe, markerOf({ ...old, gone: 0 })), why: 'seen again' });
      continue;
    }
    if (weekly) fresh.push(g);
    else if (g.baselined || prevListed.has(g.id)) standing.push(g); else fresh.push(g);
  }
  for (const g of fresh.slice(0, cfg.maxNew)) actions.push({ type: 'create', title: titleOf(g), body: bodyOf(g, nightly), id: g.id, why: 'a new group' });
  if (!weekly) standing.push(...fresh.slice(cfg.maxNew));

  for (const [id, list] of byId) {
    const open = list.filter((i) => i.state === 'OPEN').pop();
    if (!open || present.has(id) || labelled(open, cfg.quietLabel)) continue;
    if (weekly && open.m.family !== 'model') continue; // the weekly file holds model faults only; it says nothing of the rest
    if (failed.has(open.m.family) || (open.m.family === 'browser' && failed.has('browser'))) continue; // that check did not run tonight
    if (open.m.night === today) continue; // already counted tonight
    const gone = (+open.m.gone || 0) + 1;
    const marker = markerOf({ ...open.m, gone, night: today, ...(gone >= cfg.goneNights ? { closed: 'auto' } : {}) });
    const body = (open.body ?? '').replace(markerRe, marker);
    if (gone >= cfg.goneNights) actions.push({ type: 'close', number: open.number, body, comment: `Not seen in tonight's run, or last night's. Closing; it opens again as a new issue if it comes back (${nightly.run?.url ?? 'run'}).`, why: `gone ${gone} nights running` });
    else actions.push({ type: 'comment', number: open.number, body: `Not seen in tonight's run (${nightly.run?.url ?? 'run'}).`, why: 'gone once' }, { type: 'edit', number: open.number, body, why: 'gone count' });
  }

  const sb = !weekly && (standing.length || standingIssue) ? standingBody(standing, nightly, { checked: ticked }) : null;
  if (sb && (!standingIssue || standingIssue.body !== sb)) actions.push(standingIssue ? { type: 'edit', number: standingIssue.number, body: sb, why: `standing list, ${standing.length} open` } : { type: 'create', title: cfg.standingTitle, body: sb, standing: true, why: `standing list, ${standing.length} open` });
  return { actions, standing: standing.length, fresh: fresh.length };
}

/** Make the plan happen with `gh` (a function of an argument list returning stdout). */
export function apply(actions, gh, { repo, label = NIGHTLY.label, dry = false } = {}) {
  const base = repo ? ['--repo', repo] : [];
  const log = [];
  for (const a of actions) {
    const line = a.type === 'create' ? `open "${a.title}" (${a.why})` : a.type === 'comment' ? `comment on #${a.number} (${a.why})` : a.type === 'close' ? `close #${a.number} (${a.why})` : `edit #${a.number} (${a.why})`;
    log.push(line);
    if (dry) continue;
    if (a.type === 'create') gh(['issue', 'create', ...base, '--title', a.title, '--label', label, '--body', a.body]);
    else if (a.type === 'comment') gh(['issue', 'comment', String(a.number), ...base, '--body', a.body]);
    else if (a.type === 'edit') gh(['issue', 'edit', String(a.number), ...base, '--body', a.body]);
    else if (a.type === 'close') { gh(['issue', 'edit', String(a.number), ...base, '--body', a.body]); gh(['issue', 'close', String(a.number), ...base, '--comment', a.comment]); }
  }
  return log;
}

export const listIssues = (gh, repo) => JSON.parse(gh(['issue', 'list', ...(repo ? ['--repo', repo] : []), '--label', NIGHTLY.label, '--state', 'all', '--json', 'number,title,body,state,labels', '--limit', '1000']) || '[]');

export function summaryMarkdown({ actions, log, nightly, dry, standing, fresh }) {
  const s = nightly.summary ?? {};
  return [
    `## Screen checks: ${dry ? 'what the issues step would do' : 'what the issues step did'}`,
    '',
    `${nightly.groups.length} fault groups tonight; ${fresh} new, ${standing} in the standing list.${s.failed?.length ? ` Not run or failed: ${s.failed.join(', ')}.` : ''}`,
    '',
    ...(log.length ? log.map((l) => `- ${l}`) : ['- nothing']),
    ...actions.filter((a) => a.type === 'create' && !a.standing).map((a) => `\n### ${a.title}\n${a.body.replace(markerRe, '').trim()}`),
  ].join('\n');
}

export async function main(argv, { gh: ghIn, readIssues } = {}) {
  const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const nightly = JSON.parse(await readFile(arg('--nightly') ?? 'qa/.scratch/screen/nightly/nightly.json', 'utf8'));
  const repo = arg('--repo') ?? process.env.GITHUB_REPOSITORY ?? null;
  const dry = argv.includes('--dry-run');
  const gh = ghIn ?? ((a) => execFileSync('gh', a, { encoding: 'utf8', maxBuffer: 1 << 28 }).trim());
  let issues, run = (actions) => apply(actions, gh, { repo, dry });
  if (arg('--simulate-after')) {
    const { FakeGh } = await import('./lib/fake-gh.mjs');
    const fake = new FakeGh();
    const prev = JSON.parse(await readFile(arg('--simulate-after'), 'utf8'));
    apply(plan({ nightly: prev, issues: [] }).actions, fake.gh, { repo });
    issues = listIssues(fake.gh, repo);
    run = (actions) => apply(actions, fake.gh, { repo, dry: true });
  } else issues = readIssues ? readIssues() : listIssues(gh, repo);
  const p = plan({ nightly, issues, weekly: argv.includes('--weekly') });
  const log = run(p.actions);
  const opened = p.actions.filter((a) => a.type === 'create' && !a.standing).length;
  console.log(`${dry || arg('--simulate-after') ? 'would do' : 'did'}: ${log.length} action(s); ${opened} new issue(s); ${p.standing} in the standing list`);
  for (const l of log) console.log(`  ${l}`);
  if (arg('--summary')) await writeFile(arg('--summary'), summaryMarkdown({ ...p, log, nightly, dry: dry || !!arg('--simulate-after') }) + '\n');
  return { ...p, log, opened };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then(() => {}).catch((e) => { console.error(e.stack ?? e); process.exitCode = 2; });
