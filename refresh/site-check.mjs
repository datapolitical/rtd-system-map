// Is the public map answering, and does the page it serves still look like
// the map? Used by watch.mjs (hourly); kept separate so tests can stub fetch.
//
// Markers are derived from the built index.html by the caller, never
// hardcoded here: a broken deploy that serves a generic error page with a
// 200 would pass a status check but fail these.

// Every id="..." in the built page, as the literal text that must appear.
export function markersFromIndexHtml(html) {
  return [...new Set([...String(html).matchAll(/\bid="[^"]+"/g)].map((m) => m[0]))];
}

// One probe. Never throws: network/TLS/DNS failures and timeouts come back
// as { up: false, reason } so the caller can alert on them instead of dying.
export async function checkSite({ url, markers = [], fetchImpl = fetch, timeoutMs = 30_000 }) {
  let res;
  try {
    res = await fetchImpl(url, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    return { up: false, reason: `could not load (${err instanceof Error ? err.message : String(err)})` };
  }
  if (!res.ok) return { up: false, reason: `HTTP ${res.status}` };
  let body;
  try {
    body = await res.text();
  } catch (err) {
    return { up: false, reason: `could not read page (${err instanceof Error ? err.message : String(err)})` };
  }
  const missing = markers.filter((m) => !body.includes(m));
  if (missing.length) return { up: false, reason: `page is missing expected markers: ${missing.slice(0, 5).join(', ')}` };
  return { up: true };
}

// Parse the shared state file defensively: a truncated/corrupt file (an
// interrupted write, a manual edit) must never kill the hourly run before
// it can alert. Unknown state reads as "no prior alert", which
// siteTransition treats as up, so a down site still alerts once.
export function parseSentState(text) {
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

// Merge a patch into prior state (never replace): the same file holds both
// the data-change alert record and the public-address `site` state, and
// either write clobbering the other would re-fire alerts every hour.
export function mergeSentState(cur, patch) {
  return { ...(cur ?? {}), ...patch };
}

// Alert exactly once per transition. prevDown is the persisted boolean from
// the last alerted state (undefined before the first run = treated as up, so
// a site that was already down before this check existed still alerts once).
export function siteTransition(prevDown, up) {
  const wasDown = prevDown === true;
  if (!up && !wasDown) return 'down';
  if (up && wasDown) return 'recovered';
  return null;
}
