// Keeping a tile read alive while the network is away (issue #1141).
//
// A read that failed because the phone lost the network used to reject its
// tile, and MapLibre never asks for an errored tile again: the map stayed
// blank (or half drawn) until a reload. Here a failed read waits and tries
// again instead: with a short backoff, at once when the browser says it is
// online again, and at once when any other read succeeds (a tunnel often
// leaves the browser thinking it is still online). So the map gets its tiles
// as soon as the network returns, with nothing to reload.

export const RETRY_DELAYS_MS = [500, 1000, 2000, 4000];

// A failure worth waiting out: the request never reached the host (a
// rejected fetch), a temporary server answer, or this read's own timeout.
// An abort is not a failure to wait out: the map no longer wants the tile.
export function isRetryable(error, signal) {
  if (signal?.aborted) return false;
  if (error?.retry === true) return true;
  if (error?.name === 'TimeoutError') return true;
  if (error?.name === 'AbortError') return true;
  return error instanceof TypeError || error?.name === 'TypeError';
}

// A shared "the network answered" signal: a read waiting out its backoff
// starts at once when another read succeeds, instead of waiting its turn.
export function createPulse() {
  const waiters = new Set();
  return {
    add(wake) { waiters.add(wake); },
    drop(wake) { waiters.delete(wake); },
    beat() { for (const wake of [...waiters]) wake(); },
  };
}

// Wait ms, or less if the network answers (pulse) or the read is aborted.
export function waitForRetry(ms, { signal, events = globalThis, pulse, timers = globalThis } = {}) {
  return new Promise((resolve) => {
    let done = false;
    let timer = null;
    const finish = () => {
      if (done) return;
      done = true;
      if (timer != null) timers.clearTimeout?.(timer);
      signal?.removeEventListener?.('abort', finish);
      events?.removeEventListener?.('online', finish);
      pulse?.drop(finish);
      resolve();
    };
    timer = timers.setTimeout?.(finish, ms) ?? null;
    signal?.addEventListener?.('abort', finish, { once: true });
    events?.addEventListener?.('online', finish, { once: true });
    pulse?.add(finish);
  });
}

// Run `run` until it answers, retrying only the failures worth waiting out.
// onTrouble/onFine bracket the waiting (the page's notice): called once per
// read, not once per attempt.
export async function retrying(run, {
  signal, delays = RETRY_DELAYS_MS, pulse, events, wait = waitForRetry,
  onTrouble, onFine,
} = {}) {
  let troubled = false;
  const fine = () => { if (troubled) { troubled = false; onFine?.(); } };
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        const value = await run(attempt);
        pulse?.beat();
        return value;
      } catch (error) {
        if (!isRetryable(error, signal)) throw error;
        if (!troubled) { troubled = true; onTrouble?.(error); }
        await wait(delays[Math.min(attempt, delays.length - 1)], { signal, events, pulse });
        if (signal?.aborted) throw error;
      }
    }
  } finally {
    fine();
  }
}

// The one-line notice while reads wait for the network (#tile-status). It
// counts waiting reads: it stays up while any read still waits, and goes as
// soon as the last one answers.
export const OFFLINE_NOTE = 'You’re offline. The map will fill in when you reconnect.';
export const RETRY_NOTE = 'The map can’t load right now. Retrying…';

export function createNetNotice(el, { online = () => globalThis.navigator?.onLine !== false, events = globalThis } = {}) {
  let waiting = 0;
  const draw = () => {
    const text = waiting ? (online() ? RETRY_NOTE : OFFLINE_NOTE) : '';
    if (!el) return;
    el.textContent = text;
    el.hidden = !text;
  };
  events?.addEventListener?.('online', draw);
  events?.addEventListener?.('offline', draw);
  return {
    trouble() { waiting++; draw(); },
    fine() { waiting = Math.max(0, waiting - 1); draw(); },
    waiting: () => waiting,
  };
}
