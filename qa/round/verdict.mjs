// Did the evidence collector actually look at the map? Returns the reason it
// did not, or null. A round that took no captures must never read as
// "nothing new" (it did, for two weeks, in December 2026).
export function evidenceProblem(evidence) {
  const runner = (evidence?.errors ?? []).filter((e) => e.kind === 'runner').map((e) => String(e.message ?? '').split('\n')[0]);
  if (runner.length) return `collector error: ${runner[0]}`;
  if (!evidence?.captures?.length) return 'collector took 0 captures';
  return null;
}
