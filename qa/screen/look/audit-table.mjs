// The audit's answers as the table of notes/look-b.md and the rates file the report reads.
// real = the sentence is true AND a rider would see a fault; the 70% rule is applied to `real`.
//   node qa/screen/look/audit-table.mjs AUDIT_DIR [--mine mine.json] [--rates OUT.json] [--prior-json notes.json]
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export function tabulate(index, answers, mine = {}, extra = {}) {
  const out = {};
  for (const [kind, items] of Object.entries(index)) {
    const rows = items.map((it) => ({ it, a: answers[it.id] })).filter((r) => r.a), n = rows.length;
    if (!n) continue;
    const mineRows = items.map((it) => ({ it, a: answers[it.id] ?? extra[it.id] })).filter((r) => r.a);
    const c = (f) => rows.filter((r) => f(r.a)).length, ch = mineRows.filter((r) => mine[r.it.id] != null);
    const real = c((a) => a.sentence === 'true' && a.fault === 'yes');
    out[kind] = { audited: n, pool: items[0].pool, true: c((a) => a.sentence === 'true'), false: c((a) => a.sentence === 'false'), cannotTell: c((a) => a.sentence === 'cannot tell'),
      real, realShare: real / n, misdescribes: c((a) => a.wording === 'misdescribes'), faultSeen: c((a) => a.fault === 'yes'),
      checked: ch.length, agreed: ch.filter((r) => mine[r.it.id] === r.a.sentence).length, severity: real / n >= 0.7 ? 'fault' : 'note' };
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), get = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; }, dir = a[0];
  const index = JSON.parse(await readFile(`${dir}/index.json`, 'utf8')), answers = {};
  for (const f of (await readdir(dir)).filter((x) => /^answers(-\d+)?\.json$/.test(x))) Object.assign(answers, JSON.parse(await readFile(`${dir}/${f}`, 'utf8')));
  const mine = get('--mine') ? JSON.parse(await readFile(get('--mine'), 'utf8')) : {}, extra = (await readdir(dir)).includes('answers-extra.json') ? JSON.parse(await readFile(`${dir}/answers-extra.json`, 'utf8')) : {}, t = tabulate(index, answers, mine, extra);
  console.log('| kind | in run | audited | true | false | cannot tell | real (true + fault seen) | misdescribes | my check (agree/checked) | rule |\n|---|---|---|---|---|---|---|---|---|---|');
  for (const [k, r] of Object.entries(t)) console.log(`| ${k} | ${r.pool} | ${r.audited} | ${r.true} | ${r.false} | ${r.cannotTell} | ${r.real} (${Math.round(r.realShare * 100)}%) | ${r.misdescribes} of ${r.audited} | ${r.checked ? `${r.agreed}/${r.checked}` : '-'} | ${r.severity} |`);
  const all = Object.values(t), ck = all.reduce((s, r) => s + r.checked, 0), ag = all.reduce((s, r) => s + r.agreed, 0);
  console.log(`\nmy agreement with the model on the sentence: ${ag} of ${ck}`);
  if (get('--rates')) await writeFile(get('--rates'), JSON.stringify(Object.fromEntries(Object.entries(t).map(([k, r]) => [k, { real: r.realShare, n: r.audited, wording: `${r.misdescribes} of ${r.audited} misdescribe` }])), null, 1));
}
