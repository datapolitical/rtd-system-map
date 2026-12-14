// The weekly drift check (stage 4e): is the free weekly model still as good as when it was measured?
// It runs the frozen 40-item answer key (judge.mjs) on `look.model` and keeps the scores. When `look.model` is premium (listed in
// `look.premium`) it does nothing, because it would spend a plan.
//   node qa/screen/look/drift.mjs run --out DIR       judge run + score on look.model into DIR; writes DIR/drift.json (or a "skipped" line)
//   node qa/screen/look/drift.mjs check FILE --history FILE2   append one line to the history; print one message line only below a floor
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../config.mjs';

/** Whether the check runs: yes for a free model, no for a premium one. Pure. */
export function driftPlan(look = CONFIG.look) {
  const premium = (look.premium ?? []).includes(look.model) || /^(claude-|gpt-|opencode\/gpt-)/i.test(look.model);
  return premium ? { run: false, reason: `look.model ${look.model} is premium: the drift check would spend a plan` } : { run: true, model: look.model };
}

/** One history row from a model's judge scores. Pure. */
export function driftRow(date, model, s) {
  return { date, model, right: s.right, wrong: s.wrong, cannotTell: s.cannotTell, caught: s.caught, rejected: s.rejected, n: s.n };
}

/** The one line for the coordinator, or null when both floors hold. Pure. */
export function driftAlert(row, floors = CONFIG.look.drift, premium = CONFIG.look.premium ?? []) {
  const low = [];
  if (row.right < floors.minRight) low.push(`${row.right} of ${row.n ?? 40} right (floor ${floors.minRight})`);
  if (row.caught < floors.minCaught) low.push(`${row.caught} of 20 real faults caught (floor ${floors.minCaught})`);
  if (!low.length) return null;
  return `Screen checks, weekly drift check: the weekly model ${row.model} scored ${low.join(' and ')} on the answer key. look.premium lists the fallback${premium.length ? ` (${premium.join(', ')})` : ''}.`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const get = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
  const day = new Date().toISOString().slice(0, 10);
  if (cmd === 'run') {
    const out = get('--out'); if (!out) throw new Error('--out DIR');
    mkdirSync(out, { recursive: true });
    const plan = driftPlan();
    if (!plan.run) { writeFileSync(`${out}/drift.json`, JSON.stringify({ date: day, skipped: plan.reason }, null, 1)); console.log(`drift check skipped: ${plan.reason}`); }
    else {
      const here = fileURLToPath(new URL('./judge.mjs', import.meta.url));
      const sh = (...a) => execFileSync(process.execPath, [here, ...a], { stdio: 'inherit' });
      sh('run', '--model', plan.model, '--dir', out, '--max-calls', '8');
      sh('score', '--model', plan.model, '--dir', out, '--out', `${out}/judge-scores.json`);
      const scores = JSON.parse(readFileSync(`${out}/judge-scores.json`, 'utf8'));
      const s = scores[plan.model.replace(/[^A-Za-z0-9.-]+/g, '_')];
      if (!s) throw new Error('no scores for the weekly model');
      writeFileSync(`${out}/drift.json`, JSON.stringify(driftRow(day, plan.model, s), null, 1));
      console.log(`drift check: ${s.right} of ${s.n} right, caught ${s.caught}, rejected ${s.rejected}`);
    }
  } else if (cmd === 'check') {
    const row = JSON.parse(readFileSync(rest[0], 'utf8')); const hist = get('--history');
    if (row.skipped) console.error(`drift check: ${row.skipped}`);
    else {
      if (hist) appendFileSync(hist, JSON.stringify(row) + '\n');
      const line = driftAlert(row); if (line) console.log(line);
    }
  } else console.error('run --out DIR | check FILE --history FILE');
}
