// One history entry for what a rider opens over the map (#1139): a card, the search
// results, the Key, Go (or Live). While any of them is open, Back closes them before it
// leaves the site; with nothing open, Back leaves as it always did (DESIGN.md, "The
// address is the link"). The entry is rewritten in place as the set changes, so a
// sequence of opens and closes never piles up entries a rider has to press Back through.
//
// The page's own address stays the share link: the entry pushed here carries the same
// URL, which the map keeps rewriting (address.js). A Back that lands on the older
// address is reported through onPop, so the page can keep the view it is showing.
//
// Pure over the history and location it is given, so the tests can drive it with fakes
// (test/sheets-overlays.test.mjs).
export const OVERLAYS_STATE = 'rtdOverlays';

/**
 * @param {object} o
 * @param {() => Record<string, boolean>} o.snapshot  what is open now, per name
 * @param {string[]} o.order  the names, outermost first (Back closes the innermost first)
 * @param {(name: string) => void} o.close  close that overlay (the page's own close)
 * @param {History} o.history
 * @param {Location} o.location
 * @param {(fn: (event: PopStateEvent) => void) => void} [o.listen]
 * @param {(o: { previous: Record<string, boolean>, target: Record<string, boolean> | null, at: string }) => void} [o.onPop]
 */
export function createOverlayHistory({ snapshot, order, close, history, location, listen = (fn) => addEventListener('popstate', fn), onPop = () => {} }) {
  // A reload keeps the entry's state: adopt it, so Back still closes a card the address reopens.
  let mine = Boolean(history.state?.[OVERLAYS_STATE]);
  let live = false; // this page has put an overlay in an entry (a stale adopted entry must not send it Back)
  let pending = null; // our own Back in flight: { keep: the overlays reopened meanwhile }
  let popping = false; // closing for a popstate: syncs from the closers are not new actions

  const any = (state) => order.some((name) => Boolean(state?.[name]));
  const same = (a, b) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

  function sync() {
    if (popping) return;
    const now = snapshot();
    if (!mine) {
      if (!any(now)) return;
      history.pushState({ [OVERLAYS_STATE]: now }, '', location.href);
      mine = true;
      live = true;
      return;
    }
    if (any(now)) {
      if (!same(history.state?.[OVERLAYS_STATE], now)) history.replaceState({ ...(history.state ?? {}), [OVERLAYS_STATE]: now }, '', location.href);
      live = true;
      if (pending) pending.keep = now;
      return;
    }
    if (!live || pending) return;
    pending = { keep: null };
    history.back();
  }

  function pop(event) {
    const asked = pending;
    pending = null;
    const target = event.state?.[OVERLAYS_STATE] ?? null;
    const at = location.href;
    const previous = snapshot();
    // Something was opened again (a card after the search, say) before our own Back
    // landed: keep it on an entry of its own rather than close it under the rider.
    if (asked?.keep && any(asked.keep) && !target) {
      history.pushState({ [OVERLAYS_STATE]: snapshot() }, '', location.href);
      mine = true;
      return;
    }
    popping = true;
    for (const name of [...order].reverse()) if (previous[name] && !target?.[name]) close(name);
    mine = Boolean(target);
    if (!mine) live = false;
    queueMicrotask(() => { popping = false; });
    onPop({ previous, target, at });
  }

  listen(pop);
  return { sync, pop };
}
