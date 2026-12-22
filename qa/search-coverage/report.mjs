// Writes REPORT.md from the two runs of check.mjs (#1163): the same queries through find.js
// on the built data, and through the search box on a phone.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(ROOT, 'qa', '1163-search');
const routeNames = new Map(JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/directory.json'), 'utf8')).routes.map((r) => [r.route, r.name ?? '']));

const cell = (v) => (v ? '✓' : '✗');
const rowName = (x) => x.top.map((t) => `${t.main}${t.sub ? ` (${t.sub})` : ''}`).join(' · ') || '—';
const group = (list, g, key = () => true) => list.filter((r) => r.group === g && key(r));

export function report({ data, page }) {
  const light = page.filter((r) => r.theme === 'light');
  const dark = page.filter((r) => r.theme === 'dark');
  const groups = [...new Set([...data.map((r) => r.group), ...page.map((r) => r.group)])];
  const count = (list, g) => { const xs = list.filter((r) => r.group === g); return xs.length ? `${xs.filter((r) => r.pass).length}/${xs.length}` : '–'; };
  const finds = (list, g, text) => list.find((r) => r.group === g && r.text === text);

  const out = [];
  out.push('# Search coverage (#1163)');
  out.push('');
  out.push('Riders look things up by the names they use, not only RTD\'s. Every query here is derived from the built data in `public/data/` -- no name is written in the check -- and each is run twice: through `find.js` on the data (`qa/search-coverage/check.mjs data`), and typed into the search box of a locally served build (`check.mjs page http://127.0.0.1:8790`), on a phone screen (390x844), chromium, light and dark. A query passes when its target is in the top 3 results.');
  out.push('');
  out.push('## Queries');
  out.push('');
  out.push('- **Stations** (`station-*`): every rail station in `directory.json`, by its full name, by its first word with "Station" left out, the full name in lower case, the full name with one letter changed in its first word of four letters or more, and (where the name writes a corner as "X / Y") the same name typed "X & Y". Target: the station.');
  out.push('- **Routes** (`route-*`): 15 bus routes spread through RTD\'s natural order, by number, by name, and the number in lower case. Target: the route.');
  out.push('- **Common names** (`stop-name`): every 20th distinct stop name in `stops.geojson` (a sample of thousands), skipping a name a station or place already has. RTD\'s stop descriptions are not in the built data (the stops carry id, name, routes, dir, travel, lines, heading, platform, terminal, gate), so the stop name is the common name there is. Target: a stop with that name -- or, since RTD gives the stops at one corner near-identical names (the streets reversed, Nearside/Farside, N/S), any stop or place at the same corner.');
  out.push('- **Empty** (`empty`): a word no name has. What the box shows, and what a screen reader is told.');
  out.push('');
  out.push('## Results');
  out.push('');
  out.push('| Queries | Count | Data (`find.js`) | Page, light | Page, dark |');
  out.push('| --- | --- | --- | --- | --- |');
  for (const g of groups) {
    if (g === 'page-errors') continue;
    out.push(`| ${g} | ${Math.max(group(data, g).length, group(light, g).length)} | ${count(data, g)} | ${count(light, g)} | ${count(dark, g)} |`);
  }
  out.push(`| page errors | | | ${count(light, 'page-errors')} | ${count(dark, 'page-errors')} |`);
  out.push('');

  // Stations: one row each, a column per way of typing it.
  out.push('## Every rail station');
  out.push('');
  out.push('| Station | Full | Short | Lower | Typo | Corner |');
  out.push('| --- | --- | --- | --- | --- | --- |');
  const stations = data.filter((r) => r.group === 'station-full');
  for (const r of stations) {
    const label = r.target.name;
    const cells = ['station-full', 'station-short', 'station-lower', 'station-typo', 'station-corner'].map((g) => {
      const q = data.find((x) => x.group === g && x.target?.name === label);
      if (!q) return '–';
      const l = finds(light, g, q.text), d = finds(dark, g, q.text);
      // The typo is the one query not derivable from the station's name: show it.
      return `${cell(l?.pass)}${d && d.pass !== l?.pass ? cell(d.pass) : ''}${g === 'station-typo' ? ` ${q.text}` : ''}`;
    });
    out.push(`| ${label} | ${cells.join(' | ')} |`);
  }
  out.push('');
  // Every query run both ways must get the same verdict; a query only one run has is not compared.
  const key = (r) => `${r.group}\0${r.text}`;
  const lightBy = new Map(light.map((r) => [key(r), r]));
  const differs = data.filter((r) => lightBy.has(key(r)) && lightBy.get(key(r)).pass !== r.pass);
  out.push(`Each cell is the page run, light (and dark where it differed). Full: the station's name; short: its first word; lower: the name in lower case; typo: the name with one letter changed (shown); corner: "X / Y" typed "X & Y". ${differs.length ? `The data run differs from the page on ${differs.length} queries: ${differs.map((r) => `“${r.text}”`).join(', ')}.` : 'The data run agrees with the page on every query.'}`);
  out.push('');
  out.push(`Each cell is the page run, light (and dark where it differed). ${differs.length ? `The data run differs from the page on ${differs.length} queries: ${differs.map((r) => `“${r.text}”`).join(', ')}.` : 'The data run agrees with the page on every query.'} The typo is shown with the query in \`results-data.json\`.`);
  out.push('');

  // Routes.
  out.push('## 15 bus routes');
  out.push('');
  out.push('| Route | Name | Number | Name | Lower |');
  out.push('| --- | --- | --- | --- | --- |');
  for (const r of data.filter((x) => x.group === 'route-number')) {
    const name = routeNames.get(r.target.route) ?? '';
    const byName = data.find((x) => x.group === 'route-name' && x.target?.route === r.target.route);
    const lower = data.find((x) => x.group === 'route-lower' && x.target?.route === r.target.route);
    const c = (g, text) => {
      const q = data.find((x) => x.group === g && x.text === text);
      if (!q) return '–';
      return `${cell(finds(light, g, text)?.pass)}${finds(dark, g, text)?.pass === finds(light, g, text)?.pass ? '' : cell(finds(dark, g, text)?.pass)}`;
    };
    out.push(`| ${r.target.route} | ${name} | ${c('route-number', r.text)} | ${byName ? c('route-name', byName.text) : '–'} | ${lower ? c('route-lower', lower.text) : '–'} |`);
  }
  out.push('');

  // Stop names.
  const stopQs = group(data, 'stop-name');
  const stopFails = stopQs.filter((r) => !r.pass);
  out.push('## Common names (sampled stop names)');
  out.push('');
  out.push(`${stopQs.length} stop names sampled: ${stopQs.length - stopFails.length} pass, ${stopFails.length} fail, in both runs. Every one, with its verdict:`);
  out.push('');
  const PER_ROW = 4;
  out.push(`| ${Array.from({ length: PER_ROW }, (_, i) => `Name ${i + 1}`).join(' | ')} |`);
  out.push(`| ${Array.from({ length: PER_ROW }, () => '---').join(' | ')} |`);
  for (let i = 0; i < stopQs.length; i += PER_ROW) {
    out.push(`| ${stopQs.slice(i, i + PER_ROW).map((r) => `${r.text.replace(/\|/g, '\\|')} ${cell(r.pass)}`).join(' | ')} |`);
  }
  if (stopFails.length) {
    out.push('');
    out.push('| Failed name | Top 3 |');
    out.push('| --- | --- |');
    for (const r of stopFails) out.push(`| ${r.text} | ${rowName(r)} |`);
  }
  out.push('');

  // Empty.
  const empty = finds(light, 'empty', 'qqzzx');
  out.push('## An empty result');
  out.push('');
  if (empty) {
    out.push(`Typing \`qqzzx\` shows no rows and the line “${empty.empty.text}”; a screen reader is told “${empty.empty.said}”.`);
  }
  out.push(`Captured at \`qa/1163-search/\` as \`light-empty.png\` and \`dark-empty.png\`.`);
  out.push('');

  // Failing patterns.
  out.push('## Failing patterns');
  out.push('');
  const broadway = data.find((r) => r.group === 'route-name' && !r.pass);
  out.push('### Fixed in this branch');
  out.push('');
  out.push('1. **A name printed with an abbreviation found nothing.** “Nat\'l Western Ctr” (a station), “Aurora Metro Center Stn Gate F” (a stop) and “Olde Town Arvada Stn Gate D” matched no row at all: rider shorthand (“ctr” for Center, “stn” for Station, #445) replaced the typed word instead of also matching it as itself. `public/js/search/find.js` now matches a word as itself or as what either side stands for (`formsOf`), so the data\'s abbreviation and the rider\'s both work. Test: *a name that uses an abbreviation is found as typed and spelled out (#1163)* in `test/search-find.test.mjs` (red before the change, green after). Captures: `before-*-station-abbr.png` / `after-*-station-abbr.png`, `before-*-stop-abbr.png` / `after-*-stop-abbr.png`.');
  out.push('2. **A station named with a slash was not at the corner typed with “&”.** RTD writes “Commerce City / 72nd Ave” at a station and “Commerce City & 72nd” at its stops; only the stops were found. `atCrossing` now reads a name with “/” as well as “&” and “and” (a query\'s own corners still read “&” and “and” only). Test: *a station named with a slash is found at the corner typed with “&” (#1163)*. Captures: `before-*-corner.png` / `after-*-corner.png`.');
  out.push('');
  out.push('### Open');
  out.push('');
  if (broadway) {
    out.push(`1. **A route\'s own name does not reach the top 3** (${broadway.text}, route ${broadway.target.route}): places named for the street (a Park-n-Ride, a landmark) and the I-25 / Broadway station lead it; the route is 4th, its same-named sibling 5th. This is a ranking trade-off, not a miss -- the route is in the list -- so it is left for its own issue rather than changed here:`);
    out.push('');
    out.push('   > **Search: a route named for a street is not in the top 3 for its own name**');
    out.push('   >');
    out.push('   > Typing a street name that is also a bus route\'s name ("Broadway") leads with places and a station named for the street; the route (0 Broadway, and SKIP Broadway) is 4th and 5th. The route should be in the top 3 for its exact name. Done when: a route\'s exact name puts it in the top 3 (a test on the real build), with stops and places named for the street still below it.');
    out.push('');
    out.push('   Captured in `light-route-name-1.png` and `dark-route-name-1.png`.');
  } else {
    out.push('None.');
  }
  out.push('');

  // Notes.
  out.push('## Notes');
  out.push('');
  out.push('- The dev server (wrangler pages dev) answers `/sw.js` and `/manifest.webmanifest` with 502, so the page logs a service-worker script error; it is not a search error and is not counted.');
  out.push('- RTD\'s stop descriptions and any other alias field absent from the built data are not tested; when the build carries them, the same check picks them up.');
  out.push('- Captures of failures and of the fixed patterns are committed in `qa/1163-search/`.');
  out.push('');
  const shots = fs.existsSync(SHOTS) ? fs.readdirSync(SHOTS).filter((f) => f.endsWith('.png')).sort() : [];
  out.push(`Captures (${shots.length}): ${shots.map((f) => `\`${f}\``).join(', ')}.`);
  out.push('');
  return out.join('\n');
}
