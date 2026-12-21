import { fileURLToPath } from 'node:url';
import path from 'node:path';
// Comparing this weekly run's pin results with the previous weekly's (#1046).
// score.json says, per pin, found / found (partly) / missed / clean / false alarm. A pin that
// moved to a worse result is listed so a weekly report says what regressed, not just a total.

/** How bad a pin result is: higher is worse, null when the result says nothing either way. Pure. */
export function pinSeverity(row) {
  const result = row?.result;
  if (row?.status === 'not-a-fault') return result === 'clean' ? 0 : result === 'false alarm' ? 2 : null;
  switch (result) {
    case 'found': return 0;
    case 'found (partly)': return 1;
    case 'not reproduced': return 1;
    case 'missed': return 2;
    default: return null; // not this stage's kind, or no record of it
  }
}

/** Pins that got worse: the same pin id, with a higher severity now than in the previous weekly. Pure.
 * Both arguments are arrays of pin rows ({ id, kind, status, result }), as score.json's pins. */
export function worsePins(previous = [], current = []) {
  const before = new Map((previous ?? []).filter((p) => p?.id != null).map((p) => [p.id, p]));
  return (current ?? []).flatMap((p) => {
    const was = before.get(p?.id);
    if (!was) return [];
    const a = pinSeverity(was), b = pinSeverity(p);
    if (a == null || b == null || b <= a) return [];
    return [{ id: p.id, kind: p.kind ?? was.kind ?? null, was: was.result, now: p.result }];
  }).sort((x, y) => String(x.id).localeCompare(String(y.id)));
}

/** One line for a weekly report. Pure. */
export function worsePinsLine(worse, { judged = null } = {}) {
  const head = judged == null ? 'pins' : `pins (${judged} judged)`;
  if (!worse?.length) return `${head}: none got worse than the previous weekly`;
  return `${head}: ${worse.length} got worse than the previous weekly: ${worse.map((p) => `${p.id} ${p.was} -> ${p.now}`).join('; ')}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { readFile } = await import('node:fs/promises');
  const [currentFile, previousFile] = process.argv.slice(2);
  if (!currentFile || !previousFile) { console.error('usage: node qa/screen/lib/pin-weeks.mjs CURRENT_WEEKLY.json PREVIOUS_WEEKLY.json'); process.exit(64); }
  const read = async (f) => JSON.parse(await readFile(f, 'utf8'));
  const current = await read(currentFile), previous = await read(previousFile);
  const rows = current?.pins?.rows ?? current?.summary?.pins?.rows ?? [];
  const worse = worsePins(previous?.pins?.rows ?? previous?.summary?.pins?.rows ?? [], rows);
  console.log(worsePinsLine(worse, { judged: rows.length }));
  for (const p of worse) console.log(`  ${p.id} (${p.kind ?? '-'}): ${p.was} -> ${p.now}`);
}
