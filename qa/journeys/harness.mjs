// The rider-journey browser harness (#333, plan step 3).
//
// Drives the real map (the `/` page, Chromium, 390x844) through each
// start-small task the way a rider would — search, tap a result, read
// the card — records a per-step trace with screenshots, transcribes the
// map's answer with extract.mjs, and grades it with gradeJourney against
// the independent answer key. A wrong map answer is reported as a
// finding (`wrong`), never hidden; the harness changes no map code.
//
//   node qa/journeys/harness.mjs [--ids C1,C2,C4,V1,V2] [--seed 333]
//                                [--theme light|dark] [--base URL]
//                                [--at ISO] [--now] [--out DIR]
//
// Needs the site (and, for C2, the Live relay) already running:
//   PORT=8788 npm run dev &  LIVE_PORT=8789 npm run dev:live &
//
// Times: the GTFS tasks run at a simulated weekday-morning instant
// (next weekday service date, 10:07 in the feed's time zone, held with
// Playwright's clock like qa/departures.mjs) so the seeded departures
// are the ones a mid-morning rider meets; `--at ISO` overrides and
// `--now` runs everything at the real instant. C2 is always graded
// against alerts active at the driving instant, because alerts are a
// now-answer: its route is picked by the seeded generation, its
// expected headers are recomputed from a fresh Alerts.pb fetch just
// before the drive.
//
// Tasks with no driver — A1-A3 (screen-reader speech is not what this
// harness can truthfully grade) — return `not-gradable`
// with a reason. Driven: C1 C2 C3 C4 V1 V2 R1 R2 R3 P1 P2 P3 P4 R4 V3 V4.
import { chromium } from '@playwright/test';
import { transitLayerIds, assertTransitDrawn } from './prototype.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkURL } from '../../scripts/lib/ports.mjs';
import { stubAnalytics } from '../lib/analytics.mjs';
import { alertsForRoute, discoverFacilitiesLayer, fetchFacilities, loadGtfs, loadRtFeed, localParts, nextDateOfKind, stationStops } from './answer-key.mjs';
import { generateTasks, gradeJourney, START_SMALL_IDS } from './tasks.mjs';
import { busRoutesFromCard, clockToHHMM, frequentRoutes, headlineAsRow, lastTripFromCard, middayHeadwayFromHeadline, nextDepartureFor, panelHeadwayAt, parseShareHash, railPathFromRows, routeCardLine, routeOptionIndex, spacesFromSearchText, stationAnswer, sundayFrequentRoutes, sundayHeadwayFromRows, tierFromPhrase } from './extract.mjs';

export const NOT_GRADABLE_REASONS = {
  A1: 'not-gradable: screen-reader journey. Opening the Key by keyboard can be probed, but a harness cannot hear what a screen reader says about thick vs dashed lines; that needs a real-device VoiceOver pass (plan step 6).',
  A2: 'not-gradable: screen-reader journey. Keyboard reachability of a route panel is not the same as a screen-reader rider arriving at it; VoiceOver on a real device is a follow-up (plan step 6).',
  A3: 'not-gradable: screen-reader journey. Accessible name/order can be probed, but what a rider without sight actually hears (station name, next trains) needs a real-device VoiceOver pass (plan step 6).',
};

const DRIVER_IDS = ['C1', 'C2', 'C3', 'C4', 'V1', 'V2', 'R1', 'R2', 'R3', 'P1', 'P2', 'P3', 'P4', 'R4', 'V3', 'V4'];

/** Which driver (if any) runs a task, and why not when none does. Pure; tested. */
export function planTask(task) {
  const id = task?.id;
  if (DRIVER_IDS.includes(id)) return { driver: id, notGradable: false, reason: null };
  const reason = NOT_GRADABLE_REASONS[id] ??
    `not-gradable: no driver for ${id ?? 'this task'} yet (driven: C1, C2, C3, C4, V1, V2, R1, R2, R3, P1, P2, P3, P4, R4, V3, V4); scaling to the other tasks is step 7.`;
  return { driver: null, notGradable: true, reason };
}

// --- time -------------------------------------------------------------------

const addDaysYmd = (ymd, days) => {
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8) + days));
  return d.toISOString().slice(0, 10).replaceAll('-', '');
};

/** The instant that is `minutesOfDay` on `ymd` in the feed's time zone. */
export function zonedInstant(feed, ymd, minutesOfDay) {
  const y = +ymd.slice(0, 4), m = +ymd.slice(4, 6) - 1, d = +ymd.slice(6, 8);
  let guess = Date.UTC(y, m, d) + minutesOfDay * 60_000;
  for (let i = 0; i < 3; i++) {
    const p = localParts(feed, guess);
    const asIfLocal = Date.UTC(+p.ymd.slice(0, 4), +p.ymd.slice(4, 6) - 1, +p.ymd.slice(6, 8)) + p.seconds * 1000;
    if (asIfLocal === guess) break;
    guess -= asIfLocal - guess;
  }
  const p = localParts(feed, guess);
  if (p.ymd === ymd && p.seconds === minutesOfDay * 60) return new Date(guess);
  for (let s = -14 * 3600e3; s <= 14 * 3600e3; s += 1800e3) {
    const q = localParts(feed, guess + s);
    if (q.ymd === ymd && q.seconds === minutesOfDay * 60) return new Date(guess + s);
  }
  return new Date(guess);
}

/** The simulated rider now: 10:07 on the next weekday service date in the feed (today if it is still ahead). */
export function simulatedAt(feed, now = new Date()) {
  const today = localParts(feed, now).ymd;
  let day = nextDateOfKind(feed, today, 'weekday') ?? today;
  let at = zonedInstant(feed, day, 10 * 60 + 7);
  for (let guard = 0; at.getTime() <= now.getTime() + 30 * 60e3 && guard < 14; guard++) {
    day = nextDateOfKind(feed, addDaysYmd(day, 1), 'weekday') ?? addDaysYmd(day, 1);
    at = zonedInstant(feed, day, 10 * 60 + 7);
  }
  return at;
}

// --- trace ------------------------------------------------------------------

const cw = (willTry, willNotice, willAssociate, willSeeProgress, thinkAloud) =>
  ({ willTry, willNotice, willAssociate, willSeeProgress, thinkAloud });

function tracer(page, shotsDir, taskId, startedAt) {
  const steps = [];
  let n = 0;
  return {
    steps,
    async step(action, { walkthrough = null, note = null, shot = null } = {}) {
      n += 1;
      let file = null;
      if (shot) {
        file = `${taskId}-s${String(n).padStart(2, '0')}-${shot}.png`;
        await page.screenshot({ path: path.join(shotsDir, file) }).catch(() => { file = null; });
      }
      steps.push({
        n, action, note, screenshot: file ? `shots/${file}` : null,
        url: page.url(), elapsedMs: Math.round(Date.now() - startedAt),
        walkthrough,
      });
      return steps.at(-1);
    },
  };
}

// --- page helpers -------------------------------------------------------------

async function openRiderPage(browser, { base, theme, clockAt }) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    colorScheme: theme, hasTouch: true, isMobile: true, browserName: 'chromium',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubAnalytics(page);
  if (clockAt) await page.clock.install({ time: clockAt });
  await page.goto(`${base}/?theme=${theme}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 90_000 });
  await page.waitForTimeout(1200);
  return { context, page, errors };
}

async function searchOptions(page, query) {
  await page.focus('#search');
  await page.fill('#search', '');
  await page.keyboard.type(query, { delay: 25 });
  await page.waitForSelector('#search-list .opt', { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(600);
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

const cleanChip = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
  .replace(/^route\s+/i, '').replace(/\s+line$/i, '').trim();

async function scrapeCard(page) {
  return page.evaluate(() => {
    const card = document.querySelector('#card');
    if (!card || card.hidden) return null;
    const rows = [...card.querySelectorAll('.next li')].map((li) => {
      const to = li.querySelector('.to')?.cloneNode(true);
      to?.querySelector('.sr')?.remove();
      // The card states "every N min" between the headsign and the clocks (#333, #705);
      // read it apart from the headsign so a frequency can be graded on its own.
      const every = to?.querySelector('.every')?.innerText?.replace(/\s+/g, ' ').trim() ?? '';
      to?.querySelector('.every')?.remove();
      return {
        chip: li.querySelector('.chip')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
        headsign: to?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
        every,
        times: [...li.querySelectorAll('.at time')].map((t) => t.innerText.trim()),
        liveTimes: [...li.querySelectorAll('.at time.live')].length,
      };
    });
    return {
      title: card.querySelector('#card-title')?.innerText?.trim() ?? '',
      text: card.innerText.replace(/\n+/g, ' | ').slice(0, 1600),
      line: card.querySelector('.line')?.innerText?.trim() ?? null,
      headline: card.querySelector('#route-more .headline')?.innerText?.replace(/\s+/g, ' ').trim() ?? null,
      rows,
      chips: [...card.querySelectorAll('button[data-route]')].map((b) => ({ route: b.dataset.route, mode: b.dataset.mode })),
      panelRows: [...card.querySelectorAll('#route-more .week dt')].map((dt) => ({
        label: dt.innerText.trim(), value: dt.nextElementSibling?.innerText?.trim() ?? '',
      })),
      departuresText: card.querySelector('.departures')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      lastTrip: card.querySelector('.departures .last-trip')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
    };
  });
}

async function searchAndPick(page, trace, { query, choose, label, walkthrough }) {
  const options = await searchOptions(page, query);
  const idx = choose(options);
  await trace.step(`search “${query}”`, {
    walkthrough, shot: 'search', note: idx >= 0 ? `chose “${options[idx].label}”` : `no result matched; saw: ${options.map((o) => o.label).join(' / ')}`,
  });
  if (idx < 0) return null;
  await page.locator('#search-list .opt').nth(idx).click();
  await waitCard(page);
  return options[idx];
}

const searchWalk = (what, why) => cw(
  `look for ${what} to ${why}`,
  'the search box at the top (“Search routes, stations, stops”)',
  'the result whose words match what was typed',
  'a results list opens under the box',
  `I'll search for ${what}.`);

// --- drivers ------------------------------------------------------------------
// Each returns { answer, notes: [] } or { notGradableReason }.

async function driveC1(page, trace, task) {
  const { stopName, stopCode } = task.context;
  const query = stopCode || stopName;
  const picked = await searchAndPick(page, trace, {
    query, label: 'stop',
    walkthrough: searchWalk(stopCode ? `stop ${stopCode}` : stopName, 'read its next departure'),
    choose: (opts) => {
      const byCode = stopCode ? opts.findIndex((o) => o.label.includes(`Stop ${stopCode}`)) : -1;
      if (byCode >= 0) return byCode;
      return opts.findIndex((o) => o.main.toLowerCase() === String(stopName).toLowerCase() || o.label.toLowerCase().includes('rail station') && o.main.toLowerCase() === String(stopName).replace(/\s+transit center$/i, '').toLowerCase());
    },
  });
  if (!picked) return { answer: null, notes: [`search for ${query} found no matching stop/station result`] };
  const card = await scrapeCard(page);
  await trace.step('read the stop card', {
    shot: 'card', note: `card rows: ${card.rows.map((r) => `${cleanChip(r.chip)} to ${r.headsign} ${r.times.join(', ')}`).join('; ') || card.departuresText}`,
    walkthrough: cw('read the soonest row for my route', 'the “Next departures” rows on the card', 'the row whose chip is my route', 'departure clocks are listed', `At ${stopName}, which bus/train is next?`),
  });
  const routeName = task.expected?.routeName;
  const rows = card.rows.map((r) => ({ chip: cleanChip(r.chip), headsign: r.headsign, times: r.times }));
  let answer = nextDepartureFor(rows, routeName);
  const notes = [];
  if (!answer && rows.length) {
    answer = rows[0].times.map(clockToHHMM).find(Boolean) ?? null;
    notes.push(`expected route ${routeName} row not shown; used soonest row (${rows[0].chip} to ${rows[0].headsign})`);
  }
  if (!answer) notes.push(`no clock departure readable on the card (${card.departuresText || 'empty card'})`);
  return { answer, notes };
}

async function driveV1(page, trace, task) {
  const airportName = task.expected.boardingStationName;
  const dest = /to (.+?) by train/.exec(task.prompt)?.[1] ?? '';
  const picked = await searchAndPick(page, trace, {
    query: airportName.replace(/\s+Station$/, ''),
    walkthrough: searchWalk('the airport station', `get ${dest} by train`),
    choose: (opts) => opts.findIndex((o) => o.label.includes('Rail station')),
  });
  if (!picked) return { answer: null, notes: ['no rail station result for the airport'] };
  const card = await scrapeCard(page);
  await trace.step('read the airport station card', {
    shot: 'card', note: `lines to ${dest}: ${card.rows.map((r) => `${cleanChip(r.chip)} to ${r.headsign}`).join('; ')}`,
    walkthrough: cw('see which train goes to my destination', 'departure rows naming their destination', 'the row headed to my destination', 'a line and time are listed', `I landed; I need a train to ${dest}. Where do I board?`),
  });
  const rows = card.rows.map((r) => ({ chip: cleanChip(r.chip), headsign: r.headsign, times: r.times }));
  const answer = railPathFromRows(rows, dest);
  if (answer) return { answer, notes: [] };
  if (card.chips.filter((c) => c.mode === 'rail').length === 1) {
    return { answer: { line: card.chips.find((c) => c.mode === 'rail').route }, notes: ['single rail line on the card; used it as the airport line'] };
  }
  return { answer: null, notes: [`no departure row to ${dest} on the card`] };
}

async function driveV2(page, trace, task, feed) {
  const stationName = feed.stops.get(task.context.stationId)?.name ?? /leave (.+?),/.exec(task.prompt)?.[1] ?? '';
  const picked = await searchAndPick(page, trace, {
    query: stationName,
    walkthrough: searchWalk(stationName, 'see every line that leaves here and where it goes'),
    choose: (opts) => opts.findIndex((o) => o.label.includes('Rail station')),
  });
  if (!picked) return { answer: null, notes: [`no rail station result for ${stationName}`] };
  let card = await scrapeCard(page);
  await trace.step('read the station card collapsed', {
    shot: 'card', note: `rows shown: ${card.rows.map((r) => `${cleanChip(r.chip)} to ${r.headsign}`).join('; ')}`,
    walkthrough: cw('see all lines from this station', 'the departure rows and the “All departures and lines” link', 'the link expands the full serving list', 'every row/clip is listed', 'Which trains leave here, and where to?'),
  });
  const expand = page.locator('#card button.all-departures');
  if (await expand.count()) {
    await expand.first().click();
    await page.waitForTimeout(1500);
    await waitCard(page);
    card = await scrapeCard(page);
    await trace.step('expand “All departures and lines”', {
      shot: 'expanded', note: `rows: ${card.rows.map((r) => `${cleanChip(r.chip)} to ${r.headsign}`).join('; ')}`,
      walkthrough: cw('unfold the rest of the lines', 'the link at the card’s foot', 'its label says it shows all lines', 'the full list appears', 'Three rows cannot be all of them.'),
    });
  }
  const rows = card.rows.map((r) => ({ chip: cleanChip(r.chip), headsign: r.headsign, times: r.times }));
  const answer = stationAnswer(rows, card.chips);
  return {
    answer: { lines: answer.lines, ends: answer.ends },
    notes: ['ends are the outbound headsigns as the station card shows them'],
  };
}

async function driveC4(page, trace, task, feed) {
  const routeName = feed.routes.get(task.context.routeId)?.name
    ?? /route ([^:]+):/.exec(task.prompt)?.[1] ?? task.context.routeId;
  const picked = await searchAndPick(page, trace, {
    query: routeName,
    walkthrough: searchWalk(`route ${routeName}`, 'compare how often it runs now with midday'),
    choose: (opts) => opts.findIndex((o) => o.label.toLowerCase().startsWith(`route ${routeName.toLowerCase()},`) || o.label.toLowerCase().startsWith(`${routeName.toLowerCase()} line,`)),
  });
  if (!picked) return { answer: null, notes: [`no route result for ${routeName}`] };
  let card = await scrapeCard(page);
  const network = routeCardLine(card.line ?? '');
  await trace.step('read the route card (Network)', {
    shot: 'network', note: `line: ${card.line}`,
    walkthrough: cw('read how often the route usually runs', 'the card’s second line (“Every … min”)', 'the words after the route’s ends', 'a frequency is stated', `Route ${routeName} — how often, usually?`),
  });
  // The folded panel states the midday figure with its hours; read it too.
  const more = page.locator('#card button.more');
  if (await more.count()) {
    await more.first().click();
    await page.waitForTimeout(700);
    card = await scrapeCard(page);
    await trace.step('open “Times through the week”', {
      shot: 'panel', note: `headline: ${card.headline}`,
      walkthrough: cw('confirm the usual (midday) rate', 'the folded panel under the card', '“Times through the week” unfolds the week’s rates', 'the midday headline shows', 'Is the card line the midday rate?'),
    });
  }
  const midday = tierFromPhrase((card.headline ?? '').replace(/weekdays.*$/i, '').trim() || network.freq || '');
  await page.click('#live-button');
  await trace.step('turn Live on', {
    walkthrough: cw('see how the route runs now', 'the Live/Go/Network control', 'Live restates the card’s frequency for now', 'the card waits for Live’s words', 'Now — is it running more or less often?'),
  });
  const liveLine = await page.waitForFunction(() => {
    const line = document.querySelector('#card .line')?.innerText ?? '';
    return /(now|not running)/i.test(line) ? line : null;
  }, null, { timeout: 90_000 }).then((h) => h.jsonValue()).catch(() => null);
  if (!liveLine) {
    return { answer: null, notes: [`Live never restated the route card’s frequency within 90 s (midday read: ${midday.raw})`] };
  }
  card = await scrapeCard(page);
  await page.waitForTimeout(500);
  await trace.step('read the route card (Live)', {
    shot: 'live', note: `line: ${card.line}`,
    walkthrough: cw('read the current rate', 'the same second line, now saying “now”', '“Every … min now” beside the ends', 'a current frequency is stated', 'So, right now versus midday?'),
  });
  const nowTier = tierFromPhrase(routeCardLine(card.line ?? '').freq ?? '');
  return {
    answer: { tier: nowTier.tier ?? nowTier.raw, middayTier: midday.tier ?? midday.raw },
    notes: [`card said now: “${nowTier.raw}”, midday: “${midday.raw}”`],
  };
}

async function driveC2(page, trace, task) {
  const routeName = task.check.routeName;
  await page.click('#live-button');
  await trace.step('turn Live on', {
    shot: 'live-on', note: 'alerts ride on Live marks; a rider checks the line there',
    walkthrough: cw('see whether anything is wrong on my line', 'the Live control', 'Live draws alert marks on affected lines', 'Live status updates', 'Is anything wrong on my route right now?'),
  });
  const relayReady = await page.waitForFunction(() => window.sheetsLive?.go?.feedAt?.() != null, null, { timeout: 90_000 })
    .then(() => true).catch(() => false);
  if (!relayReady) {
    return { notGradableReason: 'not-gradable: the Live relay never delivered a snapshot in 90 s, so alert marks cannot be observed in this environment (start npm run dev beside npm run dev:live).' };
  }
  await page.waitForTimeout(1500);
  const picked = await searchAndPick(page, trace, {
    query: routeName,
    walkthrough: searchWalk(`route ${routeName}`, 'check it for alerts'),
    choose: (opts) => opts.findIndex((o) => o.label.toLowerCase().startsWith(`route ${routeName.toLowerCase()},`) || o.label.toLowerCase().startsWith(`${routeName.toLowerCase()} line,`)),
  });
  if (!picked) return { answer: null, notes: [`no route result for ${routeName}`] };
  await page.waitForTimeout(1500);
  // Locate the route's alert badge as a rider sees it (the drawn mark on the
  // framed line), then tap it for real and read the popup.
  const mark = await page.evaluate((route) => {
    const map = window.sheetsMap;
    if (!map) return null;
    const layers = map.getStyle().layers.map((l) => l.id).filter((id) => id.startsWith('live-alert-routes') && map.getLayer(id));
    if (!layers.length) return null;
    const hit = map.queryRenderedFeatures({ layers }).find((f) => f.properties.route === route && f.properties.kind === 'route');
    return hit ? { coords: hit.geometry.coordinates, header: hit.properties.header ?? '' } : null;
  }, routeName).catch(() => null);
  const drawn = await page.evaluate(() => window.sheetsLive?.go?.alerts?.() ?? [])
    .then((fs) => [...new Set(fs.filter((f) => f.properties?.kind === 'route').map((f) => f.properties.route))]).catch(() => []);
  if (!mark) {
    await trace.step('look for an alert mark on the line', {
      shot: 'no-mark', note: `no route alert mark for ${routeName} (route marks drawn: ${drawn.join(', ') || 'none'})`,
      walkthrough: cw('find a warning badge on my line', 'the drawn line and its tag area', 'a badge with the route on it would mean an alert', 'no badge is on the line', 'Nothing drawn on my line — so nothing wrong?'),
    });
    return { answer: [], notes: [`no alert mark drawn for route ${routeName}`] };
  }
  const point = await page.evaluate((coords) => {
    const p = window.sheetsMap.project(coords);
    return { x: p.x, y: p.y };
  }, mark.coords);
  let how = 'tap on the badge';
  await page.mouse.click(point.x, point.y).catch(() => {});
  const opened = await page.waitForSelector('.live-alert-popup b', { timeout: 6000 }).then(() => true).catch(() => false);
  if (!opened) {
    how = 'the page’s own alert tap at the badge (mouse tap missed)';
    await page.evaluate((pt) => window.sheetsLive.alertTap({ point: pt }), point).catch(() => {});
    await page.waitForSelector('.live-alert-popup b', { timeout: 8000 }).catch(() => {});
  }
  const popup = await page.evaluate(() => ({
    title: document.querySelector('.live-alert-popup b')?.innerText?.trim() ?? '',
    body: document.querySelector('.live-alert-popup p')?.innerText?.trim() ?? '',
  })).catch(() => ({ title: '', body: '' }));
  await trace.step('tap the alert badge and read it', {
    shot: 'popup', note: `${how}; popup: “${popup.title}”`,
    walkthrough: cw('read what is wrong', 'the warning badge on the line', 'tapping it opens the alert’s own words', 'the alert headline shows', 'Found a badge — what does it say?'),
  });
  return { answer: popup.title ? [popup.title] : [], notes: [how, `popup body starts: ${popup.body.slice(0, 120)}`] };
}

async function driveR3(page, trace, task) {
  const view = task.expected?.view;
  const [lon, lat] = view?.centre ?? [];
  if (!view || lon == null || lat == null) return { answer: null, notes: ['task carries no expected view'] };
  const base = new URL(page.url()).origin;
  const link = `${base}/#${view.zoom}/${lat}/${lon}`;
  const readView = async () => page.evaluate(() => {
    const m = window.sheetsMap;
    return {
      hash: location.hash,
      camera: m ? { zoom: m.getZoom(), centre: m.getCenter().toArray() } : null,
    };
  }).catch(() => ({ hash: page.url().split('#')[1] ? `#${page.url().split('#')[1]}` : '', camera: null }));
  const open = async (shot, note) => {
    await page.goto(link, { waitUntil: 'load' });
    await page.waitForFunction(() => window.sheetsReady, null, { timeout: 90_000 }).catch(() => {});
    await page.waitForTimeout(1800);
    const seen = await readView();
    await trace.step(note, {
      shot, note: `link ${link} -> hash ${seen.hash || '(none)'}${seen.camera ? `, camera zoom ${seen.camera.zoom.toFixed(2)} centre ${seen.camera.centre.map((n) => n.toFixed(5)).join(',')}` : ''}`,
      walkthrough: cw('open the shared link and land on the sender’s view', 'the map centred as the link names', 'the hash names zoom/lat/lon', 'the same view is drawn', 'Someone sent me this view — is it the view they meant?'),
    });
    return seen;
  };
  const first = await open('shared', 'open the shared link');
  const second = await open('reopened', 'reopen the shared link (round-trip)');
  const fromHash = parseShareHash(second.hash);
  const answer = second.camera
    ? { centre: second.camera.centre, zoom: second.camera.zoom }
    : fromHash && { centre: fromHash.centre, zoom: fromHash.zoom };
  return {
    answer: answer || null,
    notes: [
      `first opening hash: ${first.hash || '(none)'}`,
      `second opening hash: ${second.hash || '(none)'}`,
      `hashes agree: ${first.hash === second.hash}`,
      ...(answer ? [] : ['no settled camera or parseable hash to grade']),
    ],
  };
}

async function expandCard(page, trace, taskId, what, why) {
  const expand = page.locator('#card button.all-departures');
  if (!(await expand.count())) return null;
  await expand.first().click();
  await page.waitForTimeout(1200);
  await waitCard(page);
  const card = await scrapeCard(page);
  await trace.step(what, {
    shot: 'expanded', note: why,
    walkthrough: cw('unfold the full serving list', 'the link at the card\'s foot', 'its label says it shows all lines', 'every row is listed', 'Three rows cannot be all of them.'),
  });
  return card;
}

async function driveP2(page, trace, task, feed) {
  const originName = task.expected?.boardingStationName ?? '';
  const destName = feed.stops.get(task.check?.toStation)?.name ?? /to (.+?) by train/.exec(task.prompt)?.[1] ?? '';
  const picked = await searchAndPick(page, trace, {
    query: originName.replace(/\s+Station$/, ''),
    walkthrough: searchWalk(originName, `get to ${destName} by train`),
    choose: (opts) => opts.findIndex((o) => o.label.includes('Rail station')),
  });
  if (!picked) return { answer: null, notes: [`no rail station result for ${originName}`] };
  let card = await scrapeCard(page);
  card = (await expandCard(page, trace, task.id, 'expand the station card', `rows before expand: ${card.rows.map((r) => `${cleanChip(r.chip)} to ${r.headsign}`).join('; ')}`)) ?? card;
  await trace.step('read the origin station card', {
    shot: 'card', note: `rows: ${card.rows.map((r) => `${cleanChip(r.chip)} to ${r.headsign}`).join('; ')}`,
    walkthrough: cw('see whether a train here goes to my destination', 'departure rows naming their destination', 'the row headed to my destination', 'a line is named or none is', `From ${originName}: is there a train to ${destName}?`),
  });
  const rows = card.rows.map((r) => ({ chip: cleanChip(r.chip), headsign: r.headsign, times: r.times }));
  const direct = railPathFromRows(rows, destName);
  return direct
    ? { answer: direct, notes: [] }
    : { answer: { direct: false }, notes: ['no departure row to the destination on the fully expanded card'] };
}

// P1: "I'm near <stop> (about a 5-minute walk around it). What is the most frequent bus route
// here at midday, and when is its next departure from the nearest stop serving it?"
// Rider path: the stop's card names every route serving it, one row each, with "every N min"
// from the gap between its next two trips (#705) — so the busiest row is the most frequent
// route as the map states it. Its next departure is the first clock on that row. The answer key
// counts routes within a 400 m walk and ranks them by the feed's midday headway; the map only
// knows the one stop the rider opened, so a route that is busier a block away is a genuine gap
// the key would catch, recorded rather than smoothed over.
async function driveP1(page, trace, task, feed) {
  const { stopId } = task.context ?? {};
  const stopName = feed.stops.get(stopId)?.name ?? '';
  const query = String(stopId ?? stopName);
  const picked = await searchAndPick(page, trace, {
    query, label: 'stop',
    walkthrough: searchWalk(stopId ? `stop ${stopId}` : stopName, 'find the most frequent bus and its next departure'),
    choose: (opts) => {
      const byCode = opts.findIndex((o) => o.label.includes(`Stop ${query}`));
      if (byCode >= 0) return byCode;
      return opts.findIndex((o) => o.main.toLowerCase() === String(stopName).toLowerCase());
    },
  });
  if (!picked) return { answer: null, notes: [`search for ${query} found no matching stop result`] };
  const card = await scrapeCard(page);
  const rows = (card.rows ?? []).map((r) => ({ chip: cleanChip(r.chip), every: tierFromPhrase(r.every), times: r.times }));
  await trace.step('read the stop card: routes and how often each comes', {
    shot: 'card',
    note: `rows: ${rows.map((r) => `${r.chip}: ${r.every.minutes != null ? `every ${r.every.minutes} min` : r.every.raw || '(no frequency)'} · ${r.times.join(', ')}`).join('; ') || card.departuresText}`,
    walkthrough: cw('find the most frequent bus and its next one', 'the “Next departures” rows, one per route', 'each row states its own “every N min”', 'frequencies and clocks are listed', 'Which bus comes most often near here, and when is the next one?'),
  });
  // Most frequent = the smallest stated headway; ties go to the row the card lists first.
  const ranked = rows.filter((r) => r.every.minutes != null).sort((a, b) => a.every.minutes - b.every.minutes);
  const best = ranked[0] ?? null;
  if (!best) {
    return {
      answer: null,
      notes: [`the card stated no per-route frequency (${rows.map((r) => r.chip).join(', ') || 'no rows'}); a rider here cannot tell which bus is most frequent`],
    };
  }
  const clock = best.times.map(clockToHHMM).find(Boolean) ?? null;
  return {
    answer: { route: [best.chip], clock },
    notes: [
      `most frequent row on the card: ${best.chip} (every ${best.every.minutes} min), next ${clock ?? 'unreadable'}`,
      `all stated rates: ${ranked.map((r) => `${r.chip}=${r.every.minutes}`).join(', ')}`,
      'the map card is for the one stop opened; the key counts every route within a 400 m walk, so a busier route a block away would be a real map/key gap, not a driver error',
    ],
  };
}

// P3: "Near <stop>: is there a bus or train every 15 minutes or better at weekday noon? At 9 pm?
// Answer yes or no for each."
// Rider path: open the stop's card, which names every route serving it; then, for each route,
// search it by its number, open its card and unfold "Times through the week", reading the row
// whose hours cover noon (12:00) and the one covering 9 pm (21:00). The stop card itself shows
// next departures only, so it says nothing about noon or 9 pm: the week panel is the rider's
// one surface for this question, and it is per route, not per stop.
// The answer is yes when any route serving the stop states 15 min or better in that window, no
// when every route states a rate (or no service) worse than that, and unanswered when a route's
// panel states nothing for the window (never a silent no). The answer key measures each route at
// this stop in a one-hour window from 12:00 and 21:00; the panel's rows are route-wide and use
// the build's wider windows, so a route whose rate differs at this stop, or changes inside a
// window, could differ from the key. Recorded in the notes, not smoothed over.
async function driveP3(page, trace, task, feed) {
  const { stopId } = task.context ?? {};
  const stopName = feed.stops.get(stopId)?.name ?? '';
  const query = String(stopId ?? stopName);
  const picked = await searchAndPick(page, trace, {
    query, label: 'stop',
    walkthrough: searchWalk(stopId ? `stop ${stopId}` : stopName, 'see whether service comes every 15 minutes at noon and at 9 pm'),
    choose: (opts) => {
      const byCode = opts.findIndex((o) => o.label.includes(`Stop ${query}`));
      if (byCode >= 0) return byCode;
      return opts.findIndex((o) => o.main.toLowerCase() === String(stopName).toLowerCase());
    },
  });
  if (!picked) return { answer: null, notes: [`search for ${query} found no matching stop result`] };
  const card = await scrapeCard(page);
  const here = [...new Map([
    ...card.chips.map((c) => ({ mode: c.mode, route: c.route })),
    ...card.rows.map((r) => ({ mode: '', route: cleanChip(r.chip) })),
  ].filter((c) => c.route).map((c) => [c.route, c])).values()];
  await trace.step('read the stop card: which routes serve this stop', {
    shot: 'card',
    note: `routes: ${here.map((c) => `${c.route}${c.mode ? ` (${c.mode})` : ''}`).join(', ') || card.departuresText}`,
    walkthrough: cw('list the routes at this stop', 'the stop card\'s route chips and departure rows', 'each chip or row is one route serving here', 'the routes are listed', 'Which buses and trains stop here?'),
  });
  // Each route in turn: search it, open its card, unfold the week panel, read noon and 9 pm.
  const windows = { noon: 12 * 60, evening: 21 * 60 };
  const reads = { noon: [], evening: [] };
  for (const r of here) {
    const options = await searchOptions(page, r.route);
    const idx = options.findIndex((o) => o.label.toLowerCase().startsWith(`route ${r.route.toLowerCase()},`)
      || o.label.toLowerCase().startsWith(`${r.route.toLowerCase()} line,`));
    if (idx < 0) {
      await trace.step(`search route ${r.route}`, { shot: 'search', note: `no route result; saw: ${options.map((o) => o.label).join(' / ')}` });
      for (const key of Object.keys(windows)) reads[key].push({ route: r.route, covered: false });
      continue;
    }
    await page.locator('#search-list .opt').nth(idx).click();
    await waitCard(page);
    const more = page.locator('#card button.more');
    if (!(await more.count())) {
      await trace.step(`open route ${r.route}: no week panel`, { shot: 'route', note: 'the route card has no “Times through the week” fold' });
      for (const key of Object.keys(windows)) reads[key].push({ route: r.route, covered: false });
      continue;
    }
    if ((await more.first().getAttribute('aria-expanded')) !== 'true') { await more.first().click(); await page.waitForTimeout(600); }
    const routeCard = await scrapeCard(page);
    const headlineRow = headlineAsRow(routeCard.headline ?? '');
    const rows = [...(headlineRow ? [headlineRow] : []), ...routeCard.panelRows];
    const read = {};
    for (const [key, minutes] of Object.entries(windows)) {
      read[key] = panelHeadwayAt(rows, minutes);
      reads[key].push({ route: r.route, ...read[key] });
    }
    await trace.step(`read route ${r.route}'s week panel: noon and 9 pm`, {
      shot: 'panel',
      note: `headline: ${routeCard.headline ?? '(none)'}; rows: ${routeCard.panelRows.map((x) => `${x.label}: ${x.value}`).join('; ')} → noon ${describeWindow(read.noon)}, 9 pm ${describeWindow(read.evening)}`,
      walkthrough: cw(`read how often ${r.route} runs at noon and at 9 pm`, 'the “Times through the week” rows under the route card', 'each row names its day and hours, then its frequency', 'noon and 9 pm each fall in a row', 'At midday? In the evening?'),
    });
  }
  const yesNo = (key) => {
    const list = reads[key];
    if (!list.length) return { value: null, why: 'no route at the stop could be read' };
    // Yes when any route states 15 min or better. A row with no number ("No trips",
    // "A few trips") is a rider's no: the map said something, and it was not 15-or-better.
    // Only a window no row covers at all is unanswered, never a silent no.
    const good = list.filter((x) => x.covered && x.minutes != null && x.minutes <= 15);
    if (good.length) return { value: true, why: `${good.map((x) => `${x.route}=${x.minutes}`).join(', ')} at or better than 15 min` };
    const uncovered = list.filter((x) => !x.covered);
    if (uncovered.length) return { value: null, why: `${uncovered.map((x) => x.route).join(', ')} stated nothing for this window` };
    return { value: false, why: list.map((x) => `${x.route}=${x.minutes != null ? `${x.minutes} min` : x.raw || '(no number)'}`).join(', ') };
  };
  const noon = yesNo('noon');
  const evening = yesNo('evening');
  const perRoute = (key) => reads[key].map((x) => `${x.route}: ${describeWindow(x)}`).join('; ');
  return {
    answer: { noon: noon.value, evening: evening.value },
    notes: [
      `noon: ${noon.why} (${perRoute('noon')})`,
      `9 pm: ${evening.why} (${perRoute('evening')})`,
      'each route was opened by search and read from its week panel; the panel is route-wide, the key measures at this stop in a one-hour window, so a route that runs less often here (or changes rate inside a window) could differ',
    ],
  };
}

const describeWindow = (x) => (x.covered ? `${x.minutes != null ? `every ${x.minutes} min` : x.raw || '(no number)'}${x.label ? ` (${x.label})` : ''}` : 'not covered');

async function driveV3(page, trace, task, feed) {
  const stationName = feed.stops.get(task.context?.stationId)?.name ?? '';
  const picked = await searchAndPick(page, trace, {
    query: stationName,
    walkthrough: searchWalk(stationName, 'see which buses also stop here'),
    choose: (opts) => opts.findIndex((o) => o.label.includes('Rail station')),
  });
  if (!picked) return { answer: null, notes: [`no rail station result for ${stationName}`] };
  let card = await scrapeCard(page);
  card = (await expandCard(page, trace, task.id, 'expand “All departures and lines”', `chips before expand: ${card.chips.map((c) => `${c.route} (${c.mode})`).join(', ')}`)) ?? card;
  const buses = busRoutesFromCard(card.chips);
  await trace.step('read the bus lines on the station card', {
    shot: 'card', note: `bus chips: ${buses.join(', ') || '(none)'}; all chips: ${card.chips.map((c) => `${c.route} (${c.mode})`).join(', ')}`,
    walkthrough: cw('list every bus at this station', 'the route chips and departure rows on the expanded card', 'bus chips name the buses here', 'the bus list is read', `Which buses also serve ${stationName}?`),
  });
  return { answer: buses, notes: ['buses are the expanded station card\'s bus chips; the key counts stops within 250 m, so a bus only at a nearby separate stop is a genuine map/key gap, recorded rather than smoothed over'] };
}

async function driveP4(page, trace, task, feed) {
  const routeName = feed.routes.get(task.context?.routeId)?.name
    ?? /route ([^:]+):/.exec(task.prompt)?.[1] ?? task.context?.routeId;
  const picked = await searchAndPick(page, trace, {
    query: routeName,
    walkthrough: searchWalk(`route ${routeName}`, 'read its ends and its Sunday frequency'),
    choose: (opts) => opts.findIndex((o) => o.label.toLowerCase().startsWith(`route ${routeName.toLowerCase()},`) || o.label.toLowerCase().startsWith(`${routeName.toLowerCase()} line,`)),
  });
  if (!picked) return { answer: null, notes: [`no route result for ${routeName}`] };
  let card = await scrapeCard(page);
  const ends = routeCardLine(card.line ?? '').ends;
  await trace.step('read the route card ends', {
    shot: 'network', note: `line: ${card.line}`,
    walkthrough: cw('name where the route goes', 'the card\'s second line, before the "·"', 'the two ends either side of the dash', 'the ends are stated', `Route ${routeName} — where does it go?`),
  });
  const more = page.locator('#card button.more');
  if (await more.count()) {
    await more.first().click();
    await page.waitForTimeout(700);
    card = await scrapeCard(page);
    await trace.step('open “Times through the week”', {
      shot: 'panel', note: `rows: ${card.panelRows.map((r) => `${r.label}: ${r.value}`).join('; ')}`,
      walkthrough: cw('read the Sunday figure', 'the folded panel under the card', 'the Sunday row states its own frequency', 'Sunday is stated in minutes or as no service', 'And on Sunday — how often?'),
    });
  }
  const sunday = sundayHeadwayFromRows(card.panelRows);
  return {
    answer: { ends, sundayHeadwayMinutes: sunday.minutes },
    notes: [`card ends: ${ends.join(' – ') || '(none)'}; Sunday row read: “${sunday.raw || '(panel row not found)'}”`],
  };
}

async function driveR4(page, trace, task, feed) {
  const stationName = feed.stops.get(task.context?.stationId)?.name ?? '';
  const picked = await searchAndPick(page, trace, {
    query: stationName,
    walkthrough: searchWalk(stationName, 'tell whether anything serves it this week'),
    choose: (opts) => opts.findIndex((o) => o.main.toLowerCase() === stationName.toLowerCase()
      || o.label.toLowerCase().includes(stationName.toLowerCase())),
  });
  if (!picked) {
    return { answer: { served: false }, notes: [`search for ${stationName} found no station result a rider could open`] };
  }
  const card = await scrapeCard(page);
  const noTrips = /lists no trips|no trips here|aren’t loading/i.test(card.departuresText ?? '');
  const served = !noTrips && (card.rows.length > 0 || card.chips.length > 0);
  await trace.step('read whether the station is served', {
    shot: 'card', note: `search label: “${picked.label}”; rows: ${card.rows.length}, chips: ${card.chips.length}; departures: ${card.departuresText}`,
    walkthrough: cw('see whether trains or buses call here', 'the station card and its departure rows', 'rows and chips mean service is shown', 'service this week is visible or absent', `Is ${stationName} served at all?`),
  });
  return { answer: { served }, notes: [`search result said: “${picked.label}”`] };
}

// C3: "What time is the last trip tonight from <stop>?"
// Rider path: search the stop, open its card, read the "Last trip tonight" line, which the
// card states over the whole service day (not just the three hours next departures cover).
// The answer key's lastDeparture counts only calls a rider can board (not a trip's last stop,
// not set-down only), the same calls the map's card lists, so the two read the same timetable.
async function driveC3(page, trace, task, feed) {
  const { stopId } = task.context ?? {};
  const stopName = feed.stops.get(stopId)?.name ?? '';
  const stopCode = feed.stops.get(stopId)?.code || null;
  const query = stopCode || stopName || String(stopId);
  const picked = await searchAndPick(page, trace, {
    query, label: 'stop',
    walkthrough: searchWalk(stopCode ? `stop ${stopCode}` : stopName, 'read the last trip tonight'),
    choose: (opts) => {
      const byCode = stopCode ? opts.findIndex((o) => o.label.includes(`Stop ${stopCode}`)) : -1;
      if (byCode >= 0) return byCode;
      return opts.findIndex((o) => o.main.toLowerCase() === String(stopName).toLowerCase());
    },
  });
  if (!picked) return { answer: null, notes: [`search for ${query} found no matching stop result`] };
  const card = await scrapeCard(page);
  const read = lastTripFromCard(card.lastTrip || card.departuresText);
  await trace.step('read the stop card’s last-trip line', {
    shot: 'card',
    note: `last-trip line: “${card.lastTrip || '(none)'}”; rows: ${card.rows.length}`,
    walkthrough: cw('find when service ends here', 'the “Last trip tonight” line under the departures', 'that line names the route and clock', 'the last trip is stated or none is left', 'When is the last trip from here?'),
  });
  if (read.none) return { answer: null, notes: ['the card says no trips are left today; the key still expects a time, so this is a real map/key gap'] };
  if (!read.clock) return { answer: null, notes: [`no last-trip clock readable (“${card.lastTrip || card.departuresText || 'empty card'}”)`] };
  return {
    answer: { clock: read.clock },
    notes: [`card’s last trip: ${read.clock}${read.afterMidnight ? ' (after midnight)' : ''}`, `line read: “${read.raw}”`],
  };
}

// R2: "Which lines run every 15 minutes or better within about 2 km of <hub> at weekday noon?
// List them."
// Rider path: a researcher opens the map over downtown, asks "what's in view" (the map's own
// list of the lines drawn on screen), and then opens each line's card and reads its weekday
// midday figure ("Every N min weekdays, 9am to 3pm"). The answer is the lines whose own card
// states 15 minutes or better. The key computes the same list from GTFS for stops within 2 km
// of the hub; the view is a rectangle, not a circle, so a line drawn just outside the radius can
// appear here and a line just inside a corner can be missed -- recorded in the notes, not hidden.
async function driveR2(page, trace, task, feed) {
  const hubId = task.context?.hubStationId;
  const hub = feed.stops.get(hubId);
  const hubName = hub?.name ?? 'Union Station';
  const hubStop = stationStops(feed, hubId).find((s) => s.lon != null) ?? hub;
  const picked = await searchAndPick(page, trace, {
    query: String(hubName).replace(/\s+Station$/, ''),
    walkthrough: searchWalk(hubName, 'stand downtown and see which lines are near'),
    choose: (opts) => {
      const rail = opts.findIndex((o) => o.label.includes('Rail station'));
      return rail >= 0 ? rail : opts.findIndex((o) => o.main.toLowerCase() === String(hubName).toLowerCase());
    },
  });
  if (!picked) return { answer: null, notes: [`no station result for ${hubName}`] };

  // The downtown view: the 2 km radius fits across a phone at zoom 13 (about 5.7 km wide).
  await page.evaluate(({ lon, lat }) => new Promise((resolve) => {
    const map = window.sheetsMap;
    if (!map) return resolve(false);
    map.once('idle', () => resolve(true));
    map.jumpTo({ center: [lon, lat], zoom: 13 });
    setTimeout(() => resolve(true), 5000);
  }), { lon: hubStop.lon, lat: hubStop.lat }).catch(() => {});
  await page.waitForTimeout(1200);

  // "What's in view": the map's own list of lines drawn on this screen (#135).
  await page.evaluate(() => document.querySelector('#inview')?.click());
  await page.waitForSelector('#card.list', { timeout: 15_000 }).catch(() => {});
  const list = await scrapeCard(page);
  const inView = [...new Map((list?.chips ?? []).map((c) => [`${c.mode}:${c.route}`, c])).values()];
  await trace.step(`stand downtown and list what is in view over ${hubName}`, {
    shot: 'downtown',
    note: `in view: ${inView.map((c) => `${c.route} (${c.mode})`).join(', ') || '(none)'}`,
    walkthrough: cw('see which lines are near downtown', 'the map over the hub, then “List what’s in view”', 'the list names every line drawn on screen', 'the lines near downtown are listed', 'Which lines run near here at all?'),
  });
  if (!inView.length) return { answer: null, notes: ['the in-view list named no lines; nothing to read'] };
  await page.evaluate(() => document.querySelector('#card button.close')?.click());
  await page.waitForTimeout(300);

  // Each line's card, read for its weekday midday figure.
  const readings = [];
  for (const c of inView) {
    const code = String(c.route);
    const options = await searchOptions(page, code);
    const lower = code.toLowerCase();
    let idx = options.findIndex((o) => {
      const l = o.label.toLowerCase();
      return l.startsWith(`${lower} line,`) || l.startsWith(`route ${lower},`) || l.startsWith(`${lower},`);
    });
    if (idx < 0) idx = options.findIndex((o) => o.main.toLowerCase() === lower);
    if (idx < 0) { readings.push({ route: code, minutes: null, raw: 'no route result' }); continue; }
    await page.locator('#search-list .opt').nth(idx).click();
    await waitCard(page);
    const more = page.locator('#card button.more').first();
    if (await more.count()) {
      if ((await more.getAttribute('aria-expanded')) !== 'true') { await more.click(); await page.waitForTimeout(400); }
    }
    const card = await scrapeCard(page);
    const midday = middayHeadwayFromHeadline(card?.headline ?? '');
    readings.push({ route: code, minutes: midday.minutes, raw: midday.raw });
    await page.evaluate(() => document.querySelector('#card button.close')?.click());
    await page.waitForTimeout(150);
  }
  const lines = frequentRoutes(readings, 15);
  const stated = readings.filter((r) => r.minutes != null);
  await trace.step('read each in-view line’s weekday midday frequency', {
    shot: 'result',
    note: `${readings.length} lines read; ${stated.length} stated a midday headway; ${lines.length} are 15 min or better: ${lines.join(', ')}`,
    walkthrough: cw('list the lines that run every 15 minutes or better', 'each line’s card, then “Times through the week”', 'the headline states the weekday midday figure', 'the 15-minute list is complete', 'Which lines come at least every 15 minutes at noon?'),
  });
  return {
    answer: lines,
    notes: [
      `${lines.length} of ${readings.length} in-view lines at 15 min or better at weekday midday`,
      `readings: ${readings.map((r) => `${r.route}: ${r.raw || 'no figure'}`).join('; ')}`,
      'the view is a rectangle at zoom 13, not the key’s 2 km circle: a line drawn just outside the radius can be listed here, and one just inside a corner can be missed',
    ],
  };
}

async function driveV4(page, trace, task) {
  const facilityName = task.expected?.name ?? '';
  const options = await searchOptions(page, facilityName);
  const normName = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  const stripStation = (s) => normName(s).replace(/\s+station$/, '');
  let idx = options.findIndex((o) => normName(o.main) === normName(facilityName));
  if (idx < 0) idx = options.findIndex((o) => stripStation(o.main) === stripStation(facilityName));
  if (idx < 0) idx = options.findIndex((o) => normName(facilityName).startsWith(normName(o.main)) && normName(o.main).length >= 4);
  await trace.step(`search “${facilityName}” (nearest Park-n-Ride)`, {
    shot: 'search', note: idx >= 0 ? `chose “${options[idx].label}”` : `no matching result; saw: ${options.map((o) => o.label).join(' / ')}`,
    walkthrough: cw('find the nearest Park-n-Ride and its size', 'the search results for its name', 'the result matching the nearest facility (the map drops the word “Station”)', 'the facility is opened', 'What is the nearest Park-n-Ride, and how big?'),
  });
  if (idx < 0 || !options.length) return { answer: null, notes: [`search for ${facilityName} found no matching facility result`] };
  const opt = options[idx];
  await page.locator('#search-list .opt').nth(idx).click();
  await waitCard(page);
  const card = await scrapeCard(page);
  await trace.step('read the facility card', {
    shot: 'card', note: `card title: “${card.title}”; card text: ${card.text.slice(0, 240)}`,
    walkthrough: cw('read how many spaces it has', 'the opened card, which states its parking spaces beside its kind', '“N parking spaces” under the name', 'name and spaces are both stated', 'How big is this Park-n-Ride?'),
  });
  return {
    answer: { name: card.title || opt.main, spaces: spacesFromSearchText(`${card.text} ${opt.label} ${opt.sub}`) },
    notes: [`search result read: “${opt.label}”; opened card titled “${card.title}”`],
  };
}

// R1: "Show the Sunday network: which lines run every 30 minutes or better at midday on Sunday?
// List them."
// Rider path: a researcher first looks at the Sunday network itself (the Key's time chooser
// redraws every line for Sunday), then works through the route directory: search each route,
// open its card, unfold "Times through the week", and read the Sunday midday row. The answer is
// the routes whose own card states 30 minutes or better. The key computes the same list from
// RTD's GTFS alone, so a route the map leaves out (or overstates) is a real finding, not a
// driver guess. Budget: one search + card + panel per route, no screenshot per route.
async function driveR1(page, trace, task, feed) {
  // 1. The Sunday network, drawn: the Key's chooser redraws the map for the day in question.
  await page.locator('#key-toggle').click();
  await page.waitForSelector('#key-times button[data-time="sunday"]', { timeout: 10_000 });
  await page.locator('#key-times button[data-time="sunday"]').click();
  await page.waitForTimeout(1000);
  const shownTime = await page.locator('#key-time-now').innerText().catch(() => '');
  await trace.step('open the Key and show the Sunday network', {
    shot: 'sunday', note: `the Key’s time line now reads “${shownTime}”`,
    walkthrough: cw('see the network as it runs on Sunday', 'the Key button, then the Sunday pick', 'the time chooser names the day and redraws every line', 'the map is redrawn for Sunday', 'Which lines run often on Sunday?'),
  });
  await page.locator('#key-close').click();
  await page.waitForTimeout(300);

  // 2. Each route's card, one at a time, reading only what the card states.
  const routes = [...feed.routes.values()].sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
  const readings = [];
  for (const r of routes) {
    const code = String(r.name ?? r.routeId);
    const options = await searchOptions(page, code);
    const idx = routeOptionIndex(options, code);
    if (idx < 0) {
      readings.push({ route: code, minutes: null, raw: 'no route result', missing: true });
      continue;
    }
    await page.locator('#search-list .opt').nth(idx).click();
    await waitCard(page);
    let card = await scrapeCard(page);
    const more = page.locator('#card button.more').first();
    await more.waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
    if (await more.count()) {
      // The fold keeps its state between cards: open it only when it is closed.
      if ((await more.getAttribute('aria-expanded')) !== 'true') {
        await more.click();
        await page.waitForTimeout(350);
      }
      card = (await scrapeCard(page)) ?? card;
    }
    const sunday = sundayHeadwayFromRows(card?.panelRows ?? []);
    readings.push({
      route: card?.chips?.[0]?.route ?? code,
      code, minutes: sunday.minutes, raw: sunday.raw, found: Boolean(card),
    });
  }
  const lines = sundayFrequentRoutes(readings);
  const stated = readings.filter((r) => r.minutes != null);
  const missing = readings.filter((r) => r.missing);
  await trace.step('work through every route card’s Sunday row', {
    shot: 'result',
    note: `${readings.length} routes read; ${stated.length} stated a Sunday headway; ${lines.length} are 30 min or better`,
    walkthrough: cw('list every line that runs every 30 minutes or better on Sunday', 'each route’s card, then “Times through the week”', 'the card’s Sunday row states its own frequency', 'the Sunday list is now complete', 'Which lines are 30 minutes or better on Sunday?'),
  });
  return {
    answer: lines,
    notes: [
      `${lines.length} of ${readings.length} routes at 30 min or better on Sunday`,
      `route cards read: ${readings.map((r) => `${r.route}: ${r.raw || 'no Sunday row'}${r.missing ? ' (not found in search)' : ''}`).join('; ')}`,
      ...(missing.length ? [`no search result for ${missing.map((r) => r.route).join(', ')}: a rider cannot open these lines at all`] : []),
    ],
  };
}

const DRIVERS = { C1: driveC1, C2: driveC2, C3: driveC3, C4: driveC4, V1: driveV1, V2: driveV2, R1: driveR1, R2: driveR2, R3: driveR3, P1: driveP1, P2: driveP2, P3: driveP3, P4: driveP4, R4: driveR4, V3: driveV3, V4: driveV4 };

// --- run ----------------------------------------------------------------------

function buildReport(meta, results) {
  const rank = { wrong: 0, unanswered: 1, 'not-gradable': 2, right: 3 };
  const ordered = [...results].sort((a, b) => (rank[a.verdict] ?? 9) - (rank[b.verdict] ?? 9) || a.taskId.localeCompare(b.taskId));
  const lines = [
    `# Rider journeys run (${meta.runId})`,
    '',
    `- Seed: ${meta.seed}; theme: ${meta.theme}; viewport: 390x844 Chromium`,
    `- Simulated rider time (GTFS tasks): ${meta.atSim}; C2 graded at its driving instant`,
    `- Base: ${meta.base}; map built: ${meta.mapBuilt ?? 'unknown'}`,
    `- GTFS feed: ${meta.feedVersion ?? 'unknown'} (${(meta.feedSha256 ?? '').slice(0, 12)}…)`,
    `- Results: ${results.map((r) => `${r.taskId}=${r.verdict}`).join(', ')}`,
    '',
    'Verdicts are sorted confident-wrong first (#66). Each task shows the map\'s transcribed answer against the answer key.',
    '',
  ];
  for (const r of ordered) {
    lines.push(`## ${r.taskId} — ${r.verdict}${r.severity ? ` (severity: ${r.severity})` : ''} · ${r.personaLabel ?? ''}`, '');
    lines.push(`Prompt: ${r.prompt}`, '');
    lines.push(`Finish line: ${r.finishLine}`, '');
    if (r.reason) lines.push(`Reason: ${r.reason}`, '');
    lines.push(`Map's answer: ${JSON.stringify(r.answer)}`, '');
    lines.push(`Answer key expected: ${JSON.stringify(r.expected)}`, '');
    if (r.detail) lines.push(`Grader detail: ${JSON.stringify(r.detail)}`, '');
    if (r.notes?.length) lines.push(`Notes: ${r.notes.join('; ')}`, '');
    lines.push(`Trace (${r.trace.length} steps, ${r.seconds}s):`, '');
    for (const s of r.trace) lines.push(`- s${s.n} ${s.action}${s.note ? ` — ${s.note}` : ''}${s.screenshot ? ` [${s.screenshot}]` : ''}`);
    lines.push('');
  }
  return lines.join('\n');
}

async function main(argv = process.argv.slice(2)) {
  // Fresh worktree guard: built data is gitignored, so build it first or
  // step 1 draws blank bands (prototype.mjs guard then fails loudly).
  {
    const { existsSync } = await import('node:fs');
    const { execFileSync } = await import('node:child_process');
    if (!existsSync(new URL('../../public/data/directory.json', import.meta.url))) {
      execFileSync('bash', [new URL('../../scripts/job-prepare.sh', import.meta.url).pathname], { stdio: 'inherit' });
    }
  }
  const opts = { ids: START_SMALL_IDS, seed: 333, theme: 'light', base: checkURL(), at: null, now: false, out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--ids') opts.ids = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--seed') opts.seed = argv[++i];
    else if (a === '--theme') opts.theme = argv[++i];
    else if (a === '--base') opts.base = argv[++i].replace(/\/$/, '');
    else if (a === '--at') opts.at = argv[++i];
    else if (a === '--now') opts.now = true;
    else if (a === '--out') opts.out = argv[++i];
    else throw new Error(`unknown option ${a}`);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const out = opts.out ? path.resolve(root, opts.out) : path.join(root, 'qa/.scratch/journeys', `run-${stamp}`);
  const shotsDir = path.join(out, 'shots');
  await mkdir(shotsDir, { recursive: true });

  const feed = await loadGtfs();
  let rtAlerts = null;
  try { rtAlerts = await loadRtFeed('Alerts.pb'); } catch (e) { console.error(`alerts feed unavailable: ${e.message}`); }
  // V4's expected answer comes from RTD's ArcGIS facilities layer (the
  // answer key's own fetch, never the map's build); fetch it only when
  // V4 is asked for, since generation without it honestly skips V4.
  let facilities = null;
  if (opts.ids.includes('V4')) {
    try {
      const layer = await discoverFacilitiesLayer();
      facilities = await fetchFacilities(layer.url);
    } catch (e) { console.error(`facilities feed unavailable: ${e.message}`); }
  }
  const atSim = opts.now ? new Date() : (opts.at ? new Date(opts.at) : simulatedAt(feed));
  const { tasks, skipped } = generateTasks(feed, { seed: opts.seed, at: atSim, tasks: opts.ids, rtAlerts, facilities });
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const skipReason = new Map(skipped.map((s) => [s.id, s.reason]));
  let mapBuilt = null;
  try { mapBuilt = (await (await fetch(`${opts.base}/data/meta.json`)).json()).built ?? null; } catch { /* reported as unknown */ }

  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const results = [];
  try {
    for (const id of opts.ids) {
      const task = byId.get(id);
      const startedAt = Date.now();
      if (!task) {
        results.push({
          taskId: id, personaLabel: '', prompt: '', finishLine: '', verdict: 'not-gradable',
          reason: skipReason.get(id) ?? `not-gradable: task ${id} was not generated (unknown id or no driver input).`,
          answer: null, expected: null, detail: null, severity: null, notes: [], trace: [], seconds: 0,
        });
        continue;
      }
      const plan = planTask(task);
      if (!plan.driver) {
        results.push({
          taskId: id, personaLabel: task.personaLabel, prompt: task.prompt, finishLine: task.finishLine,
          verdict: 'not-gradable', reason: plan.reason, answer: null, expected: task.expected,
          detail: null, severity: null, notes: [], trace: [], seconds: 0,
        });
        console.log(`${id}: not-gradable — ${plan.reason}`);
        continue;
      }
      // C2's expected alerts are a now-answer: recompute at the driving instant.
      if (id === 'C2') {
        try {
          const fresh = await loadRtFeed('Alerts.pb');
          task.expected = { alerts: alertsForRoute(fresh, feed, { route: task.check.routeId, at: new Date() }).map((a) => ({ header: a.header, description: a.description, effect: a.effect })) };
        } catch { /* keep generation-time expected */ }
      }
      const { context, page, errors } = await openRiderPage(browser, {
        base: opts.base, theme: opts.theme, clockAt: id === 'C2' || opts.now ? null : atSim,
      });
      const trace = tracer(page, shotsDir, id, startedAt);
      let outcome;
      try {
        // Step-1 guard (prototype.mjs): fail loudly, never grade, when no
        // transit layer drew — blank bands mean build:data is missing.
        // Poll first: a slow first render (a busy CI runner, software GL) can
        // take longer than the page's settle wait, and a single early sample
        // would call a map that is still drawing blank. The gate itself is
        // unchanged: if nothing draws within the timeout, it still fails.
        const transitCount = () => page.evaluate(() => {
          const map = window.sheetsMap;
          if (!map) return 0;
          const ids = map.getStyle().layers.map((l) => l.id)
            .filter((id) => /^(route-|rail-|bus-|transit-|sheet-|line-|stop-)/.test(id) && map.getLayer(id));
          return ids.length ? map.queryRenderedFeatures({ layers: ids }).length : 0;
        }).catch(() => 0);
        let transitRendered = await transitCount();
        for (let waited = 0; transitRendered === 0 && waited < 30_000; waited += 1_000) {
          await page.waitForTimeout(1_000);
          transitRendered = await transitCount();
        }
        assertTransitDrawn(transitRendered);
        await trace.step('open the map', {
          shot: 'open', note: `390x844, ${opts.theme}${id === 'C2' || opts.now ? ', real clock' : `, clock held at ${atSim.toISOString()}`}`,
          walkthrough: cw('start from the whole map', 'the map with search on top', 'search is how a rider names a place/route', 'the map is drawn', 'I just opened the map.'),
        });
        outcome = await DRIVERS[id](page, trace, task, feed);
      } catch (e) {
        outcome = { notGradableReason: `not-gradable: harness could not drive this task (${String(e?.message ?? e).slice(0, 240)})` };
        await trace.step('driver stopped', { shot: 'error', note: String(e?.message ?? e).slice(0, 240) }).catch(() => {});
      }
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      await context.close().catch(() => {});
      if (outcome.notGradableReason) {
        results.push({
          taskId: id, personaLabel: task.personaLabel, prompt: task.prompt, finishLine: task.finishLine,
          verdict: 'not-gradable', reason: outcome.notGradableReason, answer: outcome.answer ?? null,
          expected: task.expected, detail: null, severity: null, notes: outcome.notes ?? [], trace: trace.steps, seconds,
        });
        console.log(`${id}: not-gradable — ${outcome.notGradableReason}`);
        continue;
      }
      const grade = gradeJourney(task, outcome.answer);
      results.push({
        taskId: id, personaLabel: task.personaLabel, prompt: task.prompt, finishLine: task.finishLine,
        verdict: grade.verdict, reason: null, answer: outcome.answer, expected: task.expected,
        detail: grade, severity: grade.severity ?? null,
        notes: [...(outcome.notes ?? []), ...(errors.length ? [`page errors: ${errors.slice(0, 3).join(' | ')}`] : [])],
        trace: trace.steps, seconds,
      });
      console.log(`${id}: ${grade.verdict} — map said ${JSON.stringify(outcome.answer)}`);
    }
  } finally {
    await browser.close();
  }
  const meta = {
    runId: stamp, seed: opts.seed, theme: opts.theme, base: opts.base,
    atSim: atSim.toISOString(), mapBuilt, feedVersion: feed.feedInfo?.version ?? null, feedSha256: feed.sha256,
  };
  await writeFile(path.join(out, 'results.json'), JSON.stringify({ meta, results }, null, 1));
  await writeFile(path.join(out, 'report.md'), buildReport(meta, results));
  console.log(`wrote ${path.join(out, 'results.json')} and report.md (${results.length} tasks)`);
  return { out, results };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((e) => { console.error(e); process.exitCode = 1; });
}
