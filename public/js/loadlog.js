// Load details: every load of the map is noted, quietly, on this phone only (issue #286). The last
// five runs stay in localStorage; a long press on the credit line ("Unofficial. Data: RTD") opens
// "Load details", where the reader can Share or Copy them after a slow load. Nothing is sent anywhere.
//
// It adds no work while the page starts: it listens for the map being ready, then waits for an idle
// moment, then reads what the browser already measured (Navigation, Paint and Resource Timing) and
// writes it. Unlike ?timing (timing.js) it wraps nothing in the map's code. No personal data: no
// address, no location, no query strings, no cookies; just times, sizes, the screen's size, the
// theme and the build.
import { translateString } from './lang.js';

export const KEY = 'rtd-load-runs';

export const KEEP = 5;
export const MAX_FILES = 24; // the slowest requests of a run; the rest only count in the totals
export const MAX_BYTES = 6000; // one run's stored size, as JSON

const round = (v) => (Number.isFinite(v) ? Math.round(v) : null);

// The path of a request without the site's address or any query: where it went, not who asked.
export function pathOf(url) {
  try { const u = new URL(url, 'https://x.invalid'); return u.host === 'x.invalid' ? u.pathname : `${u.host}${u.pathname}`; } catch { return String(url).split('?')[0]; }
}

function savedCopies(resources) {
  let n = 0;
  for (const e of resources) {
    if (e.deliveryType === 'cache' || e.deliveryType === 'cache-storage') { n++; continue; }
    // Safari may omit deliveryType. Worker involvement with no transfer, or a body with no
    // transfer from the browser cache, still identifies a saved response. A worker can also
    // fetch from the network, so workerStart alone is not enough.
    if (e.transferSize === 0 && (e.workerStart > 0 || e.encodedBodySize > 0 || e.decodedBodySize > 0)) { n++; continue; }
    if (e.transferSize > 0) continue;
    // Missing sizes and all-zero (e.g. cross-origin masked) timings cannot establish a total.
    return null;
  }
  return n;
}

// One run from what the browser measured. `seen` is { nav, paint, resources, ready, screen, ... }.
export function makeRun(seen) {
  const res = (seen.resources ?? []).filter((e) => e.responseEnd <= seen.ready + 1);
  const files = res
    .map((e) => ({ f: pathOf(e.name), s: round(e.startTime), e: round(e.responseEnd), kb: round((e.transferSize || 0) / 1024) }))
    .sort((a, b) => (b.e - b.s) - (a.e - a.s))
    .slice(0, MAX_FILES);
  const run = {
    v: 1,
    at: seen.at, // when, to the minute, in UTC
    build: seen.build ?? null,
    ready: round(seen.ready),
    stages: {
      paint: round(seen.paint), // first thing drawn: the loading line or the sketch
      arrived: round(seen.nav?.responseEnd),
      parsed: round(seen.nav?.domInteractive),
      sheet: round(seen.ready), // the opening sheet drawn (sheetsready, at first render)
      idle: round(seen.idle), // map idle: the old sheetsready yardstick, kept for comparability (#406)
    },
    // The page's own marks (main.js), ms from the navigation start: the module running, the map made,
    // its style and first tiles loaded, and the first idle (the opening sheet drawn).
    marks: seen.marks ?? null,
    sw: seen.sw ?? null, // inside-worker timings of the navigation (sw.js): boot, activate, state, match
    requests: { n: res.length, kb: round(res.reduce((s, e) => s + (e.transferSize || 0), 0) / 1024) },
    // Where the time before the page parsed went (issue: slow return visit, 2026-12-05): when the
    // service worker was reached, when the request left, when the first byte came, and whether the
    // page was in the background, prerendered or restored. All times are ms from the navigation start.
    start: {
      worker: round(seen.nav?.workerStart), // 0 when no service worker was there to start
      fetch: round(seen.nav?.fetchStart),
      request: round(seen.nav?.requestStart),
      response: round(seen.nav?.responseStart),
      activation: round(seen.nav?.activationStart), // prerendered pages only
      type: seen.nav?.type ?? null, // navigate, reload, back_forward, prerender
      hidden: seen.hidden == null ? null : Boolean(seen.hidden), // hidden at any point before ready
      // Files answered from a saved copy (the browser's or the service worker's), if knowable.
      cached: savedCopies(res),
    },
    files,
    net: seen.net ?? null,
    screen: seen.screen ?? null,
    theme: seen.theme ?? null,
    repeat: Boolean(seen.repeat),
    agent: seen.agent ?? null,
  };
  // Keep a run small: drop the slowest requests' tail until it fits.
  while (JSON.stringify(run).length > MAX_BYTES && run.files.length) run.files.pop();
  return run;
}

// The list with a run added at the front, newest first, never more than KEEP.
export function addRun(list, run, keep = KEEP) {
  return [run, ...(Array.isArray(list) ? list : [])].slice(0, keep);
}

export function parseRuns(text) {
  try {
    const list = JSON.parse(text);
    return Array.isArray(list) ? list.filter((r) => r && r.v === 1).slice(0, KEEP) : [];
  } catch { return []; }
}

const sec = (v) => (v == null ? '–' : `${(v / 1000).toFixed(1)} s`);
const msText = (v) => (v == null ? '–' : `${v} ms`);

// A run as plain text a person can read in a message.
export function formatRun(run, label = '') {
  const s = run.stages ?? {};
  const lines = [
    `${label ? `${label}: ` : ''}${run.at ?? 'unknown time'}${run.repeat ? ' (return visit)' : ' (first visit)'}`,
    `Map ready: ${sec(run.ready)}`,
    `First paint ${msText(s.paint)}, page arrived ${msText(s.arrived)}, parsed ${msText(s.parsed)}, first sheet drawn ${msText(s.sheet)}, map idle ${msText(s.idle)}`,
    ...(run.marks ? [`Marks: ${Object.entries(run.marks).map(([k, v]) => `${k} ${msText(v)}`).join(', ')}`] : []),
    ...(run.sw ? [`Service worker: fetch reached it ${msText(run.sw.boot)} after its script start${run.sw.first ? ' (just booted)' : ''}, install ${msText(run.sw.install)}, activate ${msText(run.sw.activateStart)}–${msText(run.sw.activateEnd)}, state read ${msText(run.sw.stateMs)}, cache match ${msText(run.sw.matchMs)} (${run.sw.hit ? 'saved copy' : 'network'}), worker total ${msText(run.sw.totalMs)}${run.sw.switched ? ', switched generation' : ''}`] : []),
    `Requests: ${run.requests?.n ?? '–'}, ${run.requests?.kb ?? '–'} KB`,
    ...(run.start ? [`Start: service worker reached ${msText(run.start.worker)}, request left ${msText(run.start.request)}, first byte ${msText(run.start.response)}, ${run.start.type ?? 'type unknown'}, hidden before ready: ${run.start.hidden == null ? 'unknown' : run.start.hidden ? 'yes' : 'no'}, from saved copy: ${run.start.cached ?? 'unknown'}`] : []),
    `Connection: ${run.net ? [run.net.type, run.net.downlink != null && `${run.net.downlink} Mbit/s`, run.net.rtt != null && `${run.net.rtt} ms round trip`, run.net.saveData && 'data saver on'].filter(Boolean).join(', ') || 'not reported' : 'not reported'}`,
    `Screen: ${run.screen ?? '–'}, ${run.theme ?? '–'} theme`,
    `Build: ${run.build ?? 'unknown'}`,
  ];
  if (run.files?.length) {
    lines.push('Slowest requests (start–end ms, KB):');
    for (const f of run.files) lines.push(`  ${f.f}  ${f.s}–${f.e}  ${f.kb} KB`);
  }
  if (run.agent) lines.push(run.agent);
  return lines.join('\n');
}

export function formatAll(runs) {
  const text = !runs.length
    ? 'No loads recorded on this device yet.'
    : ['RTD system map: load details', ...runs.map((r, i) => `\n${formatRun(r, i === 0 ? 'Last load' : `Load ${i + 1} back`)}`)].join('\n');
  return translateString(text);
}

export const asJson = (runs) => JSON.stringify(runs, null, 1);

// ---- In the page -------------------------------------------------------------------------------

function read() {
  try { return parseRuns(localStorage.getItem(KEY)); } catch { return []; }
}

// Was the page in the background at any point before it was ready? (A tab opened or woken behind
// another is slow for reasons that are not the map's.)
let wasHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
let readyAt = null; // when the opening sheet was drawn (sheetsready), set below
/** The opening sheet's time from the page's marks, or `now` when the mark is absent. */
export const readyFromMark = (marks, now) => marks?.find?.((m) => m.name === 'rtd:load')?.startTime ?? now;
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') wasHidden = true; });

// The last navigation's inside-worker timings (sw.js writes them to its STATE cache).
async function workerTimings() {
  try {
    const hit = await (await caches.open('sheets-state')).match(location.origin + '/__sheets-timing');
    const t = hit ? await hit.json() : null;
    return t && typeof t === 'object' ? t : null;
  } catch { return null; }
}

async function record() {
  const nav = performance.getEntriesByType('navigation')[0];
  const conn = navigator.connection;
  const run = makeRun({
    at: new Date().toISOString().slice(0, 16) + 'Z',
    ready: readyAt ?? performance.now(),
    idle: window.sheetsIdleAt ?? null,
    sw: await workerTimings(),
    nav,
    hidden: wasHidden,
    paint: performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint')?.startTime,
    resources: performance.getEntriesByType('resource'),
    marks: Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('rtd:')).map((m) => [m.name.slice(4), round(m.startTime)])),
    net: conn ? { type: conn.effectiveType ?? null, downlink: conn.downlink ?? null, rtt: conn.rtt ?? null, saveData: Boolean(conn.saveData) } : null,
    screen: `${innerWidth}×${innerHeight} @${devicePixelRatio}x`,
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    repeat: Boolean(navigator.serviceWorker?.controller),
    agent: navigator.userAgent,
    build: null,
  });
  // The build the site was published from (the deploy manifest; absent in local development).
  fetch('/deploy-manifest.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((m) => {
    if (m?.commit) run.build = `${String(m.commit).slice(0, 7)}${m.dirty ? ' (uncommitted)' : ''}`;
    try { localStorage.setItem(KEY, JSON.stringify(addRun(read(), run))); } catch { /* storage full or off: nothing is lost but the note */ }
  });
}

function whenIdle(fn) {
  if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 5000 }); else setTimeout(fn, 1500);
}

function sheet() {
  let dlg = document.getElementById('load-details');
  if (dlg) return dlg;
  dlg = document.createElement('dialog');
  dlg.id = 'load-details';
  dlg.setAttribute('aria-labelledby', 'load-details-h');
  dlg.innerHTML = `<style>
    #load-details { border: 0; padding: 16px; width: min(94vw, 460px); max-height: 80vh; border-radius: 14px; background: var(--card, #fff); color: var(--ink, #161c28); box-shadow: 0 10px 40px rgba(0,0,0,.35); }
    #load-details::backdrop { background: rgba(0,0,0,.4); }
    #load-details h2 { margin: 0 0 4px; font: 600 17px system-ui, sans-serif; }
    #load-details p { margin: 0 0 10px; font: 13px/1.4 system-ui, sans-serif; color: var(--note, #656a74); }
    #load-details pre { margin: 0 0 12px; padding: 10px; max-height: 42vh; overflow: auto; font: 11px/1.4 ui-monospace, Menlo, monospace; white-space: pre-wrap; word-break: break-all; border-radius: 8px; background: color-mix(in srgb, var(--ground, #f5f3ef) 70%, var(--card, #fff)); }
    #load-details pre:focus-visible { outline: 3px solid var(--ink, #161c28); outline-offset: -3px; border-radius: 8px; }
    #load-details .row { display: flex; gap: 8px; flex-wrap: wrap; }
    #load-details button { font: 600 14px system-ui, sans-serif; padding: 9px 16px; border-radius: 10px; border: 1px solid var(--rim, #8b8f98); background: var(--card, #fff); color: var(--ink, #161c28); }
    #load-details button:focus-visible { outline: 3px solid currentColor; outline-offset: 2px; }
  </style>
  <h2 id="load-details-h">Load details</h2>
  <p>The last loads on this device. Nothing leaves it unless you share it.</p>
  <pre tabindex="0"></pre>
  <div class="row"><button type="button" data-do="share">Share</button><button type="button" data-do="copy">Copy</button><button type="button" data-do="close">Close</button></div>
  <p role="status" class="said" style="margin:8px 0 0"></p>`;
  document.body.append(dlg);
  const said = dlg.querySelector('.said');
  const text = () => formatAll(read());
  // Keep Tab inside the modal (#974): without this, Tab past Close leaves the dialog and lands
  // on the page body, which has no focus ring. The stops are the log, then Share, Copy and Close.
  dlg.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const stops = [...dlg.querySelectorAll('pre[tabindex], button')];
    const i = stops.indexOf(document.activeElement);
    const next = wrapTabIndex(i, stops.length, e.shiftKey);
    e.preventDefault();
    if (next >= 0) stops[next].focus();
  });
  dlg.addEventListener('click', async (e) => {
    if (e.target === dlg) return dlg.close();
    const what = e.target.closest?.('button')?.dataset.do;
    if (what === 'close') dlg.close();
    if (what === 'copy') {
      try { await navigator.clipboard.writeText(`${text()}\n\n${asJson(read())}`); said.textContent = 'Copied.'; } catch { said.textContent = 'Couldn’t copy. Select the text above and copy it.'; }
    }
    if (what === 'share') {
      if (!navigator.share) { said.textContent = 'Sharing isn’t available here. Use Copy.'; return; }
      try { await navigator.share({ title: translateString('RTD system map: load details'), text: text() }); said.textContent = ''; } catch (err) { said.textContent = err?.name === 'AbortError' ? '' : 'Couldn’t share. Use Copy.'; }
    }
  });
  return dlg;
}

// The next stop in a list of `n` when Tab (or Shift+Tab) is pressed at index `i`; -1 when empty.
// The modal dialog uses it to wrap from the last stop to the first and back.
export function wrapTabIndex(i, n, backwards = false) {
  if (n <= 0) return -1;
  if (i < 0) return backwards ? n - 1 : 0;
  return backwards ? (i - 1 + n) % n : (i + 1) % n;
}

export function openDetails(from) {
  const dlg = sheet();
  dlg.querySelector('pre').textContent = formatAll(read());
  dlg.querySelector('.said').textContent = '';
  dlg.addEventListener('close', () => from?.focus?.(), { once: true });
  dlg.showModal();
  dlg.querySelector('button').focus();
}

// A long press on `el`, done with touch events on a phone and pointer events for a mouse or pen.
// iOS Safari starts a text selection and a callout on a held touch, and fires pointercancel when it
// does, so a touch hold is read from touchstart (preventDefault there stops both) and not from
// pointer events. A press that starts on a link is left alone so the link stays tappable.
export const HOLD_MS = 500;
export const SLOP = 10;
export function longPress(el, onLong, { ms = HOLD_MS, slop = SLOP, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let timer = null;
  let from = null;
  const cancel = () => { if (timer != null) clearTimer(timer); timer = null; from = null; };
  const start = (e, x, y) => {
    if (e.target?.closest?.('a, button')) return false;
    cancel();
    from = { x, y };
    timer = setTimer(() => { timer = null; from = null; onLong(); }, ms);
    return true;
  };
  const move = (x, y) => { if (from && Math.hypot(x - from.x, y - from.y) > slop) cancel(); };
  el.addEventListener('touchstart', (e) => {
    const t = e.touches?.[0];
    if (e.touches?.length > 1 || !t) return cancel();
    if (start(e, t.clientX, t.clientY)) e.preventDefault(); // no selection, no callout; a link press is not started or blocked
  }, { passive: false });
  el.addEventListener('touchmove', (e) => { const t = e.touches?.[0]; if (t) move(t.clientX, t.clientY); }, { passive: true });
  for (const t of ['touchend', 'touchcancel']) el.addEventListener(t, cancel);
  el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') start(e, e.clientX, e.clientY); });
  el.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') move(e.clientX, e.clientY); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(t, (e) => { if (e.pointerType !== 'touch') cancel(); });
}

function wire() {
  const credit = document.getElementById('credit');
  if (!credit) return;
  // A plain tap: a "Details" button at the end of the line. A long press on a 10 px line is hard to
  // land and a phone may select the text instead (Chris, 2026-11-28), so the sheet has a visible way in.
  // The button is the footer's one keyboard control (#974); the line itself is text, not a Tab stop.
  // It is in the page's markup from the first frame (#1131), so it does not pop in when this
  // module starts at ready; here it only gets its behavior (and is made if the markup lacks it).
  let btn = document.getElementById('credit-details');
  if (!btn) {
    const sep = document.createElement('span');
    sep.className = 'sep';
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '\u00b7';
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'credit-details';
    btn.textContent = 'Details';
    credit.append(sep, btn);
  }
  btn.addEventListener('click', () => openDetails(btn));
  // A link that opens it: any address with ?details.
  if (new URLSearchParams(location.search).has('details')) {
    const open = () => openDetails(btn);
    if (window.sheetsReady) setTimeout(open, 1500); else window.addEventListener('sheetsready', () => setTimeout(open, 1500), { once: true });
  }
  // Touch and mouse: a long press anywhere on the line but a link or the button.
  longPress(credit, () => openDetails(btn));
  // The browser's own menu on a long press (desktop right-click, some phones): open the sheet instead.
  credit.addEventListener('contextmenu', (e) => { if (e.target.closest?.('a, button')) return; e.preventDefault(); openDetails(btn); });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  wire();
  let done = false;
  // Ready is the first drawn sheet; recording waits for idle so both times are in, and idle
  // is reported under its own name (#406). If idle somehow never comes, sheetsready + 10 s
  // still records the run.
  const go = () => { if (done) return; done = true; readyAt ??= performance.now(); whenIdle(record); };
  // The page starts this module when the opening sheet is ready (#1131), so the event
  // may already have fired: the rtd:load mark holds the time it did, not this import's.
  if (window.sheetsReady) { readyAt = readyFromMark(performance.getEntriesByType?.('mark'), performance.now()); if (window.sheetsAll) go(); }
  else window.addEventListener('sheetsready', () => { readyAt = performance.now(); }, { once: true });
  window.addEventListener('sheetsidle', go, { once: true });
  if (!window.sheetsAll) setTimeout(go, 10000);
}
