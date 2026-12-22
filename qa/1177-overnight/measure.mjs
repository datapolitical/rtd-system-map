// Overnight (#1177): how much of the network Live says is running, and what a
// stop's card says about the last trip, at hours between the last trip and the
// first. Reads the build's own departures tables; no server needed.
//
//   node qa/1177-overnight/measure.mjs 35207 2026-12-22T08:30:00Z 2026-12-22T10:30:00Z
import { readFileSync } from 'node:fs';
import { clock, lastTripHtml, lastTripTonight } from '../../public/js/panel/departures.js';
import { nowPhrase, patternTimes, routeTiers } from '../../public/js/live-now.js';

const [stopId = '35207', ...times] = process.argv.slice(2);
const dir = 'public/data/departures/';
const index = JSON.parse(readFileSync(dir + 'index.json', 'utf8'));
const files = [];
for (let k = 0; k < index.files; k++) files.push(JSON.parse(readFileSync(`${dir}${k}.json`, 'utf8')));
const all = Object.assign({}, ...files);
const byPattern = patternTimes(files);

const nowIn = (at) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: index.tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}${p.month}${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute), seconds: Number(p.second) };
};

for (const iso of times.length ? times : ['2026-12-22T08:30:00Z']) {
  const now = nowIn(new Date(iso));
  const tiers = routeTiers(index, byPattern, now);
  const running = [...tiers].filter(([, t]) => t.running);
  const first = Math.min(...[...tiers.values()].map((t) => t.next).filter((n) => n != null));
  const record = all[stopId];
  console.log(`${iso}  Denver ${clock(now.minutes)}  routes ${tiers.size}, running now ${running.length}, first next trip ${clock(first)}`);
  if (record) console.log(`  stop ${stopId}: ${lastTripHtml(lastTripTonight([record], index, now))}`);
  console.log(`  sample: ${[...tiers].filter(([, t]) => !t.running).slice(0, 4).map(([r, t]) => `${r} ${nowPhrase(t)}`).join(' | ')}`);
}
