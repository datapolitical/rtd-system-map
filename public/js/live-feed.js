// The vehicle viewer's connection. Stop-card predictions keep their own watcher.
import { SCHEMA, applyMessage } from './realtime.js';
import { QUIET_MS } from './live-state.js';

export function liveFeed(url, { changed = () => {}, Socket = globalThis.WebSocket, clock = Date.now, later = setTimeout, cancel = clearTimeout, random = Math.random, events = globalThis.window, isOnline = () => globalThis.navigator?.onLine !== false } = {}) {
  // Back-off with jitter (0.5x-1.5x): after a relay restart every open page
  // would otherwise reconnect in lock-step on the same 1, 2, 4… schedule.
  const backoff = () => Math.min(30_000, 1000 * 2 ** Math.min(attempts++, 5) * (0.5 + random()));
  let socket = null, retry = null, active = false, paused = false, attempts = 0;
  let latest = null, heard = null, since = 0, connectedAt = 0, failed = false, incompatible = false, offline = false;
  const disconnect = () => {
    cancel(retry);
    retry = null;
    const old = socket;
    socket = null;
    try { old?.close(1000); } catch { /* already closed */ }
  };
  const connect = () => {
    if (!active || paused || socket || offline) return;
    connectedAt = clock();
    const closed = (s) => {
      if (socket !== s) return;
      socket = null;
      failed = true;
      changed();
      retry = later(connect, backoff());
    };
    try {
      const s = new Socket(url);
      socket = s;
      try { s.binaryType = 'arraybuffer'; } catch { /* text-only socket */ }
      s.onmessage = async (e) => {
        if (socket !== s) return;
        let m;
        try {
          const raw = e.data instanceof ArrayBuffer
            ? await new Response(new Blob([e.data]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
            : e.data;
          if (socket !== s) return;
          m = JSON.parse(raw);
        } catch { incompatible = true; changed(); return; }
        const state = m?.kind === 'snapshot' || m?.kind === 'update';
        const badRows = (xs) => !Array.isArray(xs) || !xs.every(Array.isArray);
        if (m?.v !== SCHEMA || !Number.isFinite(m.at) || (!state && m.kind !== 'tick') ||
            (state && m.kind === 'snapshot' && m.vehicles != null && (!(m.vehicles.at > 0) || badRows(m.vehicles.list))) ||
            (m.kind === 'update' && (badRows(m.changed ?? []) || badRows(m.seen ?? []) || (m.gone != null && !Array.isArray(m.gone))))) {
          incompatible = true;
          changed();
          return;
        }
        heard = clock();
        if (state) {
          const applied = applyMessage(latest, m);
          if (!applied) { // seq gap / delta before any snapshot: reconnect; the relay snapshots on connect (#544)
            try { s.close(1000); } catch { /* closed() resyncs */ }
            return;
          }
          latest = applied;
        }
        failed = false;
        incompatible = false;
        attempts = 0;
        changed();
      };
      s.onclose = () => closed(s);
      s.onerror = () => { closed(s); try { s.close(); } catch { /* handshake failed */ } };
    } catch {
      failed = true;
      changed();
      retry = later(connect, backoff());
    }
  };
  // No connection can be made while the device is offline: let the open socket go
  // and drop the pending retry instead of failing on a schedule. When the network
  // returns, the online handler reconnects at once.
  const wentOffline = () => {
    if (offline) return;
    offline = true;
    disconnect();
    changed();
  };
  // The browser says the network is back: don't sit out a backoff of up to 30 s.
  // A 0-1 s jitter keeps many pages from reconnecting in lock-step.
  const online = () => {
    const wasOffline = offline;
    offline = false;
    if (!active || paused || socket) { if (wasOffline) changed(); return; }
    cancel(retry);
    attempts = 0;
    retry = later(connect, random() * 1000);
    if (wasOffline) changed();
  };
  return {
    start() {
      if (active) return;
      offline = !isOnline();
      events?.addEventListener?.('online', online);
      events?.addEventListener?.('offline', wentOffline);
      active = true; since = clock(); heard = null; failed = false; incompatible = false;
      connect();
    },
    stop() {
      events?.removeEventListener?.('online', online);
      events?.removeEventListener?.('offline', wentOffline);
      active = false; offline = false; disconnect(); latest = null;
    },
    pause(value) { paused = value; if (paused) disconnect(); else connect(); },
    check() {
      if (active && !paused && socket && clock() - Math.max(heard ?? 0, connectedAt) > QUIET_MS) {
        disconnect();
        failed = true;
        connect();
      }
    },
    // `m.at` is the relay's last poll, possibly an old stored snapshot, not its clock now.
    state: () => ({ latest, now: clock(), waited: clock() - since, failed, incompatible, offline }),
  };
}
