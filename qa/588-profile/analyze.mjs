import fs from 'node:fs';
const light = JSON.parse(fs.readFileSync(new URL('./light.json', import.meta.url)));
const dark = JSON.parse(fs.readFileSync(new URL('./dark.json', import.meta.url)));
const runs = [...light.runs, ...dark.runs];
const add = (map, k, v) => { map[k] = (map[k] || 0) + v; };
const sums = {}, perRun = {}, urls = {}, urlsPer = {};
const phaseSums = {}, phaseUrls = {};
for (const r of runs) {
  const seen = new Set();
  for (const { k, ms } of r.profile.window.byFn) { add(sums, k, ms); add(perRun, k, ms / runs.length); if (!seen.has(k)) { (urls[k] ??= new Set()).add(k.split(' ').at(-1).replace(/:\d+$/, '')); seen.add(k); } }
  for (const { k, ms } of r.profile.window.byUrl) add(urlsPer, k, ms);
  for (const [ph, v] of Object.entries(r.profile.phases)) for (const { k, ms } of v.byFn) { add(phaseSums, ph + ' | ' + k, ms); }
}
const top = (o, n) => Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,n);
console.log('TOP FUNCTIONS (sum of 10 runs, ms)');
for (const [k,v] of top(sums,40)) console.log(String(Math.round(v)).padStart(5), Math.round(v/runs.length).toString().padStart(4)+'/run', k);
console.log('\nTOP URLS (sum of 10 runs, ms)');
for (const [k,v] of top(urlsPer,30)) console.log(String(Math.round(v)).padStart(5), Math.round(v/runs.length).toString().padStart(4)+'/run', k);
console.log('\nTOP BY PHASE (sum of 10 runs, ms)');
for (const [k,v] of top(phaseSums,60)) console.log(String(Math.round(v)).padStart(5), k);
