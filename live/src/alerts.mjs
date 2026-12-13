// Pushover alerts when Live vehicles keep falling back from GraphQL to the
// public feed. Pure state with an injected clock and sender, so tests need no
// network and no real keys. The Durable Object persists this state in its
// storage (it hibernates and restarts) and calls `attemptSend` after a cycle
// has published. See DESIGN.md, "Live data".

export const WINDOW = 30;
export const ALERT_AT = 24;
export const RECOVER_AT = 30;
export const GAP_MS = 10 * 60_000;
export const RETRY_MS = 60_000;
export const SEND_TIMEOUT_MS = 5_000;
export const ALERT_TITLE = 'RTD map: live vehicles on backup feed';
export const RECOVERY_TITLE = 'RTD map: live vehicles back on GraphQL';

export function initialAlertState() {
  return {
    window: [], // last WINDOW outcomes: { source, reason, detail, at }
    alerted: false, // an alert push has gone out and not yet recovered
    alertFailedSince: null, // when the backup run behind the alert began (ms)
    consecutiveGraphql: 0,
    pending: null, // { kind: 'alert'|'recovery', title, message }
    lastAttemptAt: null,
    lastCycleAt: null,
  };
}

const denver = (ms) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(ms));

const duration = (ms) => {
  const mins = Math.max(1, Math.round(ms / 60_000));
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
};

function mostCommon(window) {
  const counts = new Map();
  for (const o of window) {
    if (o.source !== 'public') continue;
    const k = `${o.reason}|${o.detail ?? ''}`;
    const c = counts.get(k) ?? { n: 0, reason: o.reason, detail: o.detail };
    c.n += 1;
    counts.set(k, c);
  }
  return [...counts.values()].sort((a, b) => b.n - a.n)[0] ?? null;
}

export function alertMessage(state) {
  const fails = state.window.filter((o) => o.source === 'public');
  const common = mostCommon(state.window);
  const started = fails[0]?.at ?? state.lastCycleAt;
  let body = `${fails.length} of the last ${WINDOW} vehicle cycles fell back to the public feed`;
  if (common) body += common.reason === 'no-key' ? '' : ` (most common: ${common.detail || common.reason})`;
  body += `, starting ${started ? denver(started) : 'earlier'} (Denver time).`;
  if (common?.reason === 'no-key') body += ' The RTD_GRAPHQL_API_KEY secret is missing.';
  else if (common && /HTTP (401|403)\b/.test(common.detail ?? '')) body += ' The GraphQL key may have been rotated.';
  body += ' The map keeps working on the public feed.';
  return { title: ALERT_TITLE, message: body };
}

export function recoveryMessage(state, now) {
  const since = state.alertFailedSince ?? state.lastCycleAt ?? now;
  return { title: RECOVERY_TITLE, message: `Live vehicles were on the backup feed for ${duration(now - since)}. The map kept working on the public feed.` };
}

/**
 * Record one vehicle cycle's source decision. `outcome` is
 * `{ source: 'graphql'|'public', reason, detail }`. Mutates and returns state;
 * sets `state.pending` when a push is due (one at a time, retried by
 * `attemptSend` until it goes out). A polling gap over GAP_MS clears the window.
 */
export function recordCycle(state, outcome, now) {
  if (state.lastCycleAt != null && now - state.lastCycleAt > GAP_MS) {
    // A quiet gap is the normal case (polling runs only while a viewer is
    // connected), so clearing `alerted`/`alertFailedSince`/`pending` here
    // would lose a recovery push due after an overnight recovery and
    // repeat the alert if the outage is still on. Reset only the window
    // and the consecutive-success count.
    state.window = [];
    state.consecutiveGraphql = 0;
  }
  state.window.push({ source: outcome.source, reason: outcome.reason ?? null, detail: outcome.detail ?? null, at: now });
  state.window = state.window.slice(-WINDOW);
  state.lastCycleAt = now;
  state.consecutiveGraphql = outcome.source === 'graphql' ? state.consecutiveGraphql + 1 : 0;

  // GraphQL is back before the alert went out: it is stale, and would otherwise
  // arrive after recovery and block the recovery message behind it.
  if (state.pending?.kind === 'alert' && state.consecutiveGraphql >= RECOVER_AT) {
    state.pending = null;
    state.lastAttemptAt = null;
    state.alertFailedSince = null;
  }

  if (!state.pending) {
    if (!state.alerted) {
      const fails = state.window.filter((o) => o.source === 'public');
      if (fails.length >= ALERT_AT) {
        state.alertFailedSince = fails[0].at;
        state.pending = { kind: 'alert', ...alertMessage(state) };
      }
    } else if (state.consecutiveGraphql >= RECOVER_AT) {
      state.pending = { kind: 'recovery', ...recoveryMessage(state, now) };
    }
  }
  return state;
}

/**
 * Whether `state` is worth writing to storage now: the push bookkeeping
 * changed, the count of fallback cycles in the window changed, or the last
 * cycle time has moved on by half the gap (so a restart doesn't read a quiet
 * gap that isn't one). A steady run (healthy, or in a settled outage) writes
 * about every five minutes, not every cycle. Returns what to remember as
 * `saved` after writing, or null for no write. `saved` is null before the first write.
 */
export function needsWrite(state, saved) {
  const fails = state.window.filter((o) => o.source === 'public').length;
  const key = JSON.stringify([state.alerted, state.alertFailedSince, state.pending, state.lastAttemptAt, fails, state.alerted ? Math.min(state.consecutiveGraphql, RECOVER_AT) : 0]);
  if (saved && saved.key === key && state.lastCycleAt - saved.lastCycleAt < GAP_MS / 2) return null;
  return { key, lastCycleAt: state.lastCycleAt };
}

async function withTimeout(promise, ms) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Send `state.pending`, if due, through `sender({ title, message })`, which
 * resolves to a response-like `{ ok, status }`. Time-boxed; a failure keeps
 * the pending push for the next qualifying cycle, at most once a minute.
 * `sender: null` means alerting is off (missing secrets): nothing is sent.
 * Logs exactly one `live alert:` line per attempt.
 */
export async function attemptSend(state, { sender, now = Date.now(), log = console.log, timeoutMs = SEND_TIMEOUT_MS } = {}) {
  if (!state.pending || !sender) return false;
  if (state.lastAttemptAt != null && now - state.lastAttemptAt < RETRY_MS) return false;
  const pending = state.pending;
  state.lastAttemptAt = now;
  try {
    const res = await withTimeout(Promise.resolve().then(() => sender(pending)), timeoutMs);
    if (!res?.ok) {
      log(`live alert: send failed status=${res?.status ?? 'error'}`);
      return false;
    }
  } catch {
    log('live alert: send failed status=error');
    return false;
  }
  log(`live alert: sent kind=${pending.kind}`);
  state.pending = null;
  state.lastAttemptAt = null;
  if (pending.kind === 'alert') {
    state.alerted = true;
  } else {
    Object.assign(state, initialAlertState(), { lastCycleAt: state.lastCycleAt, window: state.window, consecutiveGraphql: state.consecutiveGraphql });
  }
  return true;
}

/** The real Pushover sender, or null when either secret is missing. Token and
 * user go only in the form body, never the URL, and are never logged. */
export function pushoverSender({ token, user, fetchImpl = fetch } = {}) {
  if (!token || !user) return null;
  return async ({ title, message }) => {
    const body = new URLSearchParams({ token, user, title, message, priority: '0' });
    const res = await fetchImpl('https://api.pushover.net/1/messages.json', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    return { ok: res.ok, status: res.status };
  };
}
