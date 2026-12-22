import { readFile } from 'node:fs/promises';
const r = JSON.parse(await readFile(new URL('./results.json', import.meta.url)));
const seen = new Map();
for (const s of r.screens) for (const x of s.strings) {
  if (x.data) continue;
  const k = x.text;
  if (!seen.has(k)) seen.set(k, new Set());
  seen.get(k).add(`${s.id}${x.attr ? ' ['+x.attr+']' : ''}${x.sr ? ' (sr)' : ''}`);
}
const english = /\b(the|and|or|of|to|for|with|from|this|that|these|those|is|are|was|were|be|been|will|would|can|could|should|may|might|must|not|no|yes|you|your|we|our|they|their|it|its|at|in|on|by|as|if|when|where|what|which|who|how|why|all|any|some|more|most|less|least|now|next|last|first|only|also|about|over|under|up|down|out|off|here|there|today|tomorrow|tonight|minutes?|hours?|days?|late|early|time|stop|stops|route|routes|bus|buses|train|trains|station|stations|street|service|trip|trips|available|seats?|live|scheduled|departures?|loading|search|show|key|map|mode|network|go|dark|light|details|share|copy|copied|close|open|tap|press|enter|click|view|list|zoom|in|out|location|direction|north|south|east|west|bound|heading|coming|toward|nearest|vehicle|vehicles|alerts?|passengers?|accepting|empty|full|standing|room|crushed|few|many|wheelchair|accessible|weekday|weekdays|saturday|sunday|monday|tuesday|wednesday|thursday|friday|morning|evening|daytime|rush|hour|hours|min|mins|ago|just|uncommitted|unknown|offline|reload|try|again|error|failed|couldn't|couldn|isn|aren|don|doesn|won|can't|cannot)\b/i;
const out = [...seen].filter(([t]) => english.test(t)).map(([t, where]) => ({ text: t, where: [...where].slice(0,4) }));
console.log(JSON.stringify(out, null, 1));
console.error(`${out.length} suspect of ${seen.size} unique`);
