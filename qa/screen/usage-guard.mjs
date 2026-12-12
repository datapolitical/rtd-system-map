// The weekly run's usage guard: read the Codex plan's weekly percent from a usage snapshot and say whether to skip.
//   node qa/screen/usage-guard.mjs [--limit 90]    reads RTD_USAGE_URL (and RTD_USAGE_HOST as the Host header) itself
// Exit 0 = run (or unknown: variables unset, fetch failed, no codex entry); exit 3 = skip, with one line on stdout.
// The snapshot holds objects with an `id` ('codex') and `windows` [{label, usedPercent}]; the weekly window is the one
// whose label says "week", else the last. No address is kept in the repository: only the variable names.
import { fileURLToPath } from 'node:url';

/** The Codex weekly used percent from a snapshot, or null. Pure. */
export function codexWeeklyPercent(snapshot) {
  const seen = [];
  const walk = (x) => {
    if (!x || typeof x !== 'object') return;
    if (!Array.isArray(x) && x.id === 'codex' && Array.isArray(x.windows)) seen.push(x);
    for (const v of Object.values(x)) walk(v);
  };
  walk(snapshot);
  const wins = seen[0]?.windows;
  if (!wins?.length) return null;
  const w = wins.find((k) => /week/i.test(String(k.label ?? ''))) ?? wins[wins.length - 1];
  return Number.isFinite(Number(w.usedPercent)) ? Number(w.usedPercent) : null;
}

/** 'skip' when the percent is at or over the limit; 'run' otherwise, including when it is unknown. Pure. */
export function guardDecision(percent, limit = 90) {
  return percent != null && percent >= limit ? 'skip' : 'run';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--limit'), limit = i >= 0 ? Number(process.argv[i + 1]) : 90;
  const url = process.env.RTD_USAGE_URL;
  if (!url) process.exit(0);
  try {
    const headers = process.env.RTD_USAGE_HOST ? { Host: process.env.RTD_USAGE_HOST } : {};
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
    const pct = codexWeeklyPercent(await res.json());
    if (guardDecision(pct, limit) === 'skip') { console.log(`the Codex plan's weekly use is ${Math.round(pct)}%, at or over ${limit}%`); process.exit(3); }
  } catch { /* unreadable: run anyway */ }
  process.exit(0);
}
