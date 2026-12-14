// Seeded random-exploration pass (#333, plan step 5).
//
// Beyond the 20 scripted tasks: sample stops, rail stations and routes
// from the feed with a seed, drive each through the real map (search →
// card, one reused page, clock held at the simulated rider instant),
// transcribe what a rider reads, and grade it against the independent
// answer key. Invariants: a sampled stop's next departure for its next
// route, a sampled station's rail lines, a sampled route's ends (by
// terminal-station identity) and Sunday midday headway. A wrong verdict
// is a finding, saved with its screenshot, never smoothed over.
//
//   node qa/journeys/explore.mjs [--seed 3333] [--theme light|dark]
//                                [--base URL] [--out DIR]
//                                [--stops N] [--stations N] [--routes N]
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkURL } from '../../scripts/lib/ports.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';
import { gradeAnswer, loadGtfs, localParts, matchTerminalEnds, nextDateOfKind, nextDepartures, railLinesAtStation, routeEnds, routesAtStop, servicesOn, stationOfStop, stationStops, windowHeadway } from './answer-key.mjs';
import { clockToHHMM, nextDepartureFor, routeCardLine, sundayHeadwayFromRows } from './extract.mjs';
import { simulatedAt } from './harness.mjs';
import { seededRng } from './tasks.mjs';

const byId = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
function sample(rng, pool, n) {
  const copy = [...pool].sort((a, b) => byId(a.key, b.key));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

const cleanChip = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
  .replace(/^route\s+/i, '').replace(/\s+line$/i, '').trim();

async function searchOptions(page, query) {
  await page.focus('#search');
  await page.fill('#search', '');
  await page.keyboard.type(query, { delay: 20 });
  await page.waitForSelector('#search-list .opt', { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(500);
  return page.evaluate(() => [...document.querySelectorAll('#search-list .opt')].map((el, i) => ({
    i,
    label: el.getAttribute('aria-label') ?? '',
    main: el.querySelector('.main')?.innerText?.trim() ?? '',
    sub: el.querySelector('.sub')?.innerText?.trim() ?? '',
  })));
}

async function waitCard(page) {
  await page.waitForSelector('#card:not([hidden])', { timeout: 30_000 });
  await page.waitForFunction(() => {
    const box = document.querySelector('#card .departures');
    return !box || box.hidden || !box.textContent.includes('Loading departures');
  }, null, { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(400);
}

async function scrapeCard(page) {
  return page.evaluate(() => {
    const card = document.querySelector('#card');
    if (!card || card.hidden) return null;
    const rows = [...card.querySelectorAll('.next li')].map((li) => {
      const to = li.querySelector('.to')?.cloneNode(true);
      to?.querySelector('.sr')?.remove();
      return {
        chip: li.querySelector('.chip')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
        headsign: to?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
        times: [...li.querySelectorAll('.at time')].map((t) => t.innerText.trim()),
      };
    });
    return {
      title: card.querySelector('#card-title')?.innerText?.trim() ?? '',
      text: card.innerText.replace(/\n+/g, ' | ').slice(0, 1200),
      line: card.querySelector('.line')?.innerText?.trim() ?? null,
      rows,
      chips: [...card.querySelectorAll('button[data-route]')].map((b) => ({ route: b.dataset.route, mode: b.dataset.mode })),
      panelRows: [...card.querySelectorAll('#route-more .week dt')].map((dt) => ({
        label: dt.innerText.trim(), value: dt.nextElementSibling?.innerText?.trim() ?? '',
      })),
    };
  });
}

async function pick(page, query, choose) {
  const options = await searchOptions(page, query);
  const idx = choose(options);
  if (idx < 0) return { picked: null, options };
  await page.locator('#search-list .opt').nth(idx).click();
  await waitCard(page);
  return { picked: options[idx], options };
}

async function expandIfPresent(page) {
  const expand = page.locator('#card button.all-departures');
  if (!(await expand.count())) return;
  await expand.first().click();
  await page.waitForTimeout(1200);
  await waitCard(page);
}

function routeTerminals(feed, routeId, dateYmd) {
  const byTerminal = new Map();
  for (const d of routeEnds(feed, routeId, { dateYmd })) {
    const id = d.terminalStation ?? d.terminalStopId;
    if (!id) continue;
    const entry = byTerminal.get(id) ?? byTerminal.set(id, {
      id, name: feed.stops.get(id)?.name ?? d.terminalName ?? id, names: new Set(),
    }).get(id);
    if (d.terminalName) entry.names.add(d.terminalName);
    entry.names.add(entry.name);
    for (const h of d.headsigns ?? []) entry.names.add(h);
  }
  return [...byTerminal.values()].map((t) => ({ id: t.id, name: t.name, names: [...t.names] }));
}

async function main(argv = process.argv.slice(2)) {
  const opts = { seed: '3333', theme: 'light', base: checkURL(), out: null, stops: 8, stations: 4, routes: 4 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--seed') opts.seed = argv[++i];
    else if (a === '--theme') opts.theme = argv[++i];
    else if (a === '--base') opts.base = argv[++i].replace(/\/$/, '');
    else if (a === '--out') opts.out = argv[++i];
    else if (a === '--stops') opts.stops = Number(argv[++i]);
    else if (a === '--stations') opts.stations = Number(argv[++i]);
    else if (a === '--routes') opts.routes = Number(argv[++i]);
    else throw new Error(`unknown option ${a}`);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const out = opts.out ? path.resolve(root, opts.out) : path.join(root, 'qa/.scratch/journeys', `explore-${stamp}`);
  const shotsDir = path.join(out, 'shots');
  await mkdir(shotsDir, { recursive: true });

  const feed = await loadGtfs();
  const atSim = simulatedAt(feed);
  const todayYmd = localParts(feed, atSim).ymd;
  const weekdayYmd = nextDateOfKind(feed, todayYmd, 'weekday') ?? todayYmd;
  const sundayYmd = nextDateOfKind(feed, todayYmd, 'sunday');
  const rng = seededRng(opts.seed);

  // Pools are sorted before the seeded shuffle, so the draw is stable.
  // Boardable stops only: a terminus where every trip ends (the card
  // rightly says "Trips end here. Nothing boards at this stop.") has a
  // GTFS arrival but no departure a rider can take, so it cannot be
  // sampled for a next-departure invariant (Run 3 exploration).
  const boardable = (stopId) => nextDepartures(feed, stopId, { at: atSim, limit: 8 })
    .some((d) => {
      const calls = feed.byTrip.get(d.tripId) ?? [];
      const idx = calls.findIndex((e) => e.stopId === stopId);
      // Within the card's own horizon ("No departures in the next 3
      // hours" — Run 3: a stop whose next boardable bus is ~6 h away
      // grades the card truthful, not wrong).
      return idx >= 0 && idx < calls.length - 1 && (d.departure - atSim) <= 3 * 3600 * 1000;
    });
  const stopPool = [...feed.stops.values()]
    .filter((s) => !s.parent && s.code)
    .map((s) => ({ key: s.stopId, stop: s }))
    .filter(({ stop }) => boardable(stop.stopId));
  const sampledStops = sample(rng, stopPool, opts.stops);

  const stationIdsAll = [...new Set([...feed.stops.values()].map((s) => s.parent || s.stopId))].sort(byId);
  const stationPool = stationIdsAll
    .filter((id) => railLinesAtStation(feed, id, { dateYmd: weekdayYmd }).length)
    .map((id) => ({ key: id, id }));
  const sampledStations = sample(rng, stationPool, opts.stations);

  const weekdayServices = servicesOn(feed, weekdayYmd);
  const routePool = [...feed.routes.values()]
    .filter((r) => !r.isRail && [...feed.trips.values()].some((t) => t.routeId === r.routeId && weekdayServices.has(t.serviceId)))
    .map((r) => ({ key: r.routeId, route: r }));
  const sampledRoutes = sample(rng, routePool, opts.routes);

  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    colorScheme: opts.theme, hasTouch: true, isMobile: true, browserName: 'chromium',
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await stubAnalytics(page);
  await page.clock.install({ time: atSim });
  await page.goto(`${opts.base}/?theme=${opts.theme}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 90_000 });
  await page.waitForTimeout(1200);

  const results = [];
  const shot = async (name) => {
    const file = `${name}.png`;
    await page.screenshot({ path: path.join(shotsDir, file) }).catch(() => {});
    return `shots/${file}`;
  };

  for (const { stop } of sampledStops) {
    const next = nextDepartures(feed, stop.stopId, { at: atSim, limit: 8 })
      .find((d) => {
        const calls = feed.byTrip.get(d.tripId) ?? [];
        const idx = calls.findIndex((e) => e.stopId === stop.stopId);
        return idx >= 0 && idx < calls.length - 1 && (d.departure - atSim) <= 3 * 3600 * 1000;
      });
    const { picked } = await pick(page, String(stop.code), (o) => o.findIndex((x) => x.label.includes(`Stop ${stop.code}`)));
    const id = `stop-${stop.code}`;
    if (!picked) { results.push({ id, kind: 'stop', verdict: 'unanswered', detail: `search for stop ${stop.code} (${stop.name}) found no result`, shot: await shot(id) }); continue; }
    const card = await scrapeCard(page);
    const rows = card.rows.map((r) => ({ chip: cleanChip(r.chip), headsign: r.headsign, times: r.times }));
    const got = nextDepartureFor(rows, next.routeName);
    const grade = gradeAnswer({ id, check: { kind: 'next-departure' }, expected: { seconds: next.seconds } }, got);
    results.push({
      id, kind: 'stop', verdict: grade.verdict,
      detail: `stop ${stop.code} (${stop.name}): GTFS next is route ${next.routeName} ${next.clock} to ${next.headsign}; card rows: ${rows.map((r) => `${r.chip} to ${r.headsign} ${r.times.join(',')}`).join('; ') || '(none)'}`,
      shot: await shot(id),
    });
  }

  for (const { id: stationId } of sampledStations) {
    const stationName = feed.stops.get(stationId)?.name ?? stationId;
    const expectedLines = railLinesAtStation(feed, stationId, { dateYmd: weekdayYmd }).map((l) => l.routeName);
    let { picked } = await pick(page, stationName.replace(/\s+Station$/, ''), (o) => o.findIndex((x) => x.label.includes('Rail station')));
    const id = `station-${stationId}`;
    let retryNote = '';
    if (!picked) {
      // A rider retypes the name naturally when the feed's exact string
      // (punctuation and all) finds nothing: retry with the distinctive
      // words, as a person would. Disclosed in the detail either way.
      const retry = stationName.replace(/[^a-zA-Z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 1).slice(0, 3).join(' ');
      ({ picked } = await pick(page, retry, (o) => o.findIndex((x) => x.label.includes('Rail station'))));
      if (picked) retryNote = ` (found on retry query “${retry}”; verbatim feed name found nothing)`;
    }
    if (!picked) { results.push({ id, kind: 'station', verdict: 'unanswered', detail: `search for ${stationName} found no rail station result`, shot: await shot(id) }); continue; }
    await expandIfPresent(page);
    const card = await scrapeCard(page);
    const gotLines = [...new Set(card.chips.filter((c) => c.mode === 'rail').map((c) => c.route))];
    const grade = gradeAnswer({ id, check: { kind: 'route-list' }, expected: { routes: expectedLines } }, gotLines);
    results.push({
      id, kind: 'station', verdict: grade.verdict,
      detail: `${stationName}: GTFS rail lines ${expectedLines.join(', ')}; card rail chips ${gotLines.join(', ') || '(none)'}${retryNote}`,
      shot: await shot(id),
    });
  }

  for (const { route } of sampledRoutes) {
    const { picked } = await pick(page, route.name, (o) => o.findIndex((x) => x.label.toLowerCase().startsWith(`route ${route.name.toLowerCase()},`) || x.label.toLowerCase().startsWith(`${route.name.toLowerCase()} line,`)));
    const id = `route-${route.routeId}`;
    if (!picked) { results.push({ id, kind: 'route', verdict: 'unanswered', detail: `search for route ${route.name} found no result`, shot: await shot(id) }); continue; }
    let card = await scrapeCard(page);
    const ends = routeCardLine(card.line ?? '').ends;
    const more = page.locator('#card button.more');
    if (await more.count()) {
      await more.first().click();
      await page.waitForTimeout(700);
      card = await scrapeCard(page);
    }
    const sunday = sundayHeadwayFromRows(card.panelRows);
    const terminals = routeTerminals(feed, route.routeId, weekdayYmd);
    const endsGrade = matchTerminalEnds(ends.filter(Boolean), terminals);
    let sundayNote = 'not checked (no Sunday in feed window)';
    let sundayOk = true;
    if (sundayYmd) {
      const exp = windowHeadway(feed, route.routeId, { dateYmd: sundayYmd, window: [9 * 3600, 15 * 3600] }).headwayMinutes;
      sundayOk = (exp == null && sunday.minutes == null) || (exp != null && sunday.minutes != null && Math.abs(sunday.minutes - exp) <= Math.max(2, Math.round(exp * 0.1)));
      sundayNote = `Sunday: GTFS ${exp ?? 'no service'} min; card row “${sunday.raw || '(not found)'}”`;
    }
    const verdict = endsGrade.ok && sundayOk ? 'right' : 'wrong';
    results.push({
      id, kind: 'route', verdict,
      detail: `route ${route.name}: card ends ${ends.join(' – ') || '(none)'} vs GTFS terminals ${terminals.map((t) => t.name).join(', ')} (match: ${endsGrade.ok ? 'ok' : `missing ${endsGrade.missing} extra ${endsGrade.extra}`}); ${sundayNote}`,
      shot: await shot(id),
    });
  }

  await browser.close();
  const meta = {
    seed: opts.seed, theme: opts.theme, base: opts.base, atSim: atSim.toISOString(),
    feedVersion: feed.feedInfo?.version ?? null, feedSha256: feed.sha256,
    counts: { stops: sampledStops.length, stations: sampledStations.length, routes: sampledRoutes.length },
  };
  await writeFile(path.join(out, 'results.json'), JSON.stringify({ meta, results, pageErrors: pageErrors.slice(0, 5) }, null, 1));
  const rank = { wrong: 0, unanswered: 1, right: 2 };
  const lines = [
    `# Exploration pass (seed ${opts.seed}, ${opts.theme})`,
    '',
    `- Simulated rider time: ${meta.atSim}; feed ${meta.feedVersion ?? 'unknown'}`,
    `- Sampled: ${sampledStops.length} stops, ${sampledStations.length} stations, ${sampledRoutes.length} routes`,
    `- Results: ${results.map((r) => `${r.id}=${r.verdict}`).join(', ')}`,
    '',
  ];
  for (const r of [...results].sort((a, b) => (rank[a.verdict] ?? 9) - (rank[b.verdict] ?? 9))) {
    lines.push(`## ${r.id} (${r.kind}) — ${r.verdict}`, '', r.detail, '', `Screenshot: ${r.shot}`, '');
  }
  await writeFile(path.join(out, 'report.md'), lines.join('\n'));
  console.log(results.map((r) => `${r.id}: ${r.verdict}`).join('\n'));
  console.log(`wrote ${path.join(out, 'results.json')} and report.md (${results.length} samples)`);
  return { out, results };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((e) => { console.error(e); process.exitCode = 1; });
}
