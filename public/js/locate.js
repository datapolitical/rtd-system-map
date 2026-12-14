// Opt-in "show my location" (#386). The position lives only in this page's
// memory and map layers and the rider's on/off choice — never coordinates, never logged,
// never sent anywhere. One watchPosition per activation, started only on a
// tap or (on load) when the choice is on and permission reads 'granted'.
const BLUE = '#1a73e8';
const offset = (lon, lat, metres, bearingRad) => {
  const d = metres / 6371008.8, p = lat * Math.PI / 180;
  const p2 = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(bearingRad));
  const l2 = lon * Math.PI / 180 + Math.atan2(Math.sin(bearingRad) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(p2));
  return [l2 * 180 / Math.PI, p2 * 180 / Math.PI];
};
export function accuracyRing(lon, lat, radius) {
  const r = Number.isFinite(radius) && radius > 0 ? radius : 10;
  const ring = [];
  for (let i = 0; i < 48; i++) ring.push(offset(lon, lat, r, i * Math.PI / 24));
  ring.push(ring[0]);
  return ring;
}
export function headingCone(lon, lat, heading, radius) {
  if (!Number.isFinite(heading)) return null;
  const h = heading * Math.PI / 180, spread = 0.42, r = Math.max(radius || 0, 30);
  const ring = [[lon, lat]];
  for (let i = 0; i <= 10; i++) ring.push(offset(lon, lat, r, h - spread + (2 * spread * i) / 10));
  ring.push([lon, lat]);
  return ring;
}
export function locateData({ longitude, latitude, accuracy, heading }) {
  const features = [{
    type: 'Feature', geometry: { type: 'Polygon', coordinates: [accuracyRing(longitude, latitude, accuracy)] },
    properties: { kind: 'accuracy' },
  }];
  const cone = headingCone(longitude, latitude, heading, accuracy);
  if (cone) features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [cone] }, properties: { kind: 'heading' } });
  features.push({
    type: 'Feature', geometry: { type: 'Point', coordinates: [longitude, latitude] }, properties: { kind: 'dot' },
  });
  return { type: 'FeatureCollection', features };
}
export function locateLayers(data) {
  return [
    { id: 'my-location-accuracy', type: 'fill', source: 'my-location',
      filter: ['==', ['get', 'kind'], 'accuracy'],
      paint: { 'fill-color': BLUE, 'fill-opacity': 0.14 } },
    { id: 'my-location-accuracy-line', type: 'line', source: 'my-location',
      filter: ['==', ['get', 'kind'], 'accuracy'],
      paint: { 'line-color': BLUE, 'line-width': 1.2, 'line-opacity': 0.55 } },
    { id: 'my-location-heading', type: 'fill', source: 'my-location',
      filter: ['==', ['get', 'kind'], 'heading'],
      paint: { 'fill-color': BLUE, 'fill-opacity': 0.28 } },
    { id: 'my-location-halo', type: 'circle', source: 'my-location',
      filter: ['==', ['get', 'kind'], 'dot'],
      paint: { 'circle-radius': 10, 'circle-color': '#ffffff', 'circle-stroke-color': BLUE, 'circle-stroke-width': 1.5 } },
    { id: 'my-location-dot', type: 'circle', source: 'my-location',
      filter: ['==', ['get', 'kind'], 'dot'],
      paint: { 'circle-radius': 6.5, 'circle-color': BLUE, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } },
  ];
}

const CHOICE_KEY = 'rtd-locate-choice';
// Key-legend anchor (#386 follow-up, prod 4ba7f182): the locate BUTTON is
// always rendered above #steps, pressed or not, so the legend must clear its
// top in both states — gating on `on` let the off-state circle cover the
// key's first route numbers. A showing status pill or tip likewise clears.
// Locate OFF still leaves the map itself (layers/dot) exactly as before.
export function keyBottomAnchor({ tipVisible = false, locateTop = null, statusTop = null, tipTop = null, stepsTop }) {
  const tops = [stepsTop];
  if (Number.isFinite(locateTop)) tops.push(locateTop);
  if (Number.isFinite(statusTop)) tops.push(statusTop);
  if (tipVisible && Number.isFinite(tipTop)) tops.push(tipTop);
  return Math.min(...tops);
}
export const isStandalone = () => {
  try { return Boolean(globalThis.matchMedia?.('(display-mode: standalone)')?.matches || globalThis.navigator?.standalone === true); } catch { return false; }
};
export const appleMobile = () => {
  try {
    const ua = globalThis.navigator?.userAgent ?? '';
    const ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && (globalThis.navigator?.maxTouchPoints ?? 0) > 1);
    return Boolean(ios && !/CriOS|FxiOS|EdgiOS/.test(ua) && (/Safari/i.test(ua) || isStandalone()));
  } catch { return false; }
};
/** #533: feature-detect Chrome's <geolocation> element; never browser-sniff. */
export const supportsGeolocationElement = (win = globalThis) => {
  try { return 'HTMLGeolocationElement' in win; } catch { return false; }
};
/** The rider's dot and its white halo are the top two layers, always (#467): over every marker, pointer, line, name, stop letter
 * and alert mark. Layers other modules add later (Live's alert marks, a drawing added after load) would cover them, so whoever adds
 * layers calls this afterwards. A no-op when they are already last, so a settled map is not touched. */
export const DOT_LAYERS = ['my-location-halo', 'my-location-dot'];
export function raiseDot(map) {
  try {
    if (typeof map.moveLayer !== 'function' || typeof map.getLayersOrder !== 'function') return;
    const order = map.getLayersOrder();
    if (order.at(-2) === DOT_LAYERS[0] && order.at(-1) === DOT_LAYERS[1]) return;
    for (const id of DOT_LAYERS) if (map.getLayer(id)) map.moveLayer(id);
  } catch { /* a style change in flight: the next add raises them again */ }
}

export function initLocate(map, { onFix = null, button, offButton = null, status = null, statusMs = 6000, tip = null, tipClose = null, isAppleMobile, isStandalone: standaloneFn, geolocation, permissions, storage, doc, createRecovery = null, recoveryHost = null } = {}) {
  const store = storage ?? (() => { try { return globalThis.localStorage; } catch { return null; } })();
  const remember = (on) => { try { store?.setItem(CHOICE_KEY, on ? 'on' : 'off'); } catch {} };
  const rememberedOn = () => { try { return store?.getItem(CHOICE_KEY) === 'on'; } catch { return false; } };
  const TIP_KEY = 'rtd-locate-tip';
  const TAPS_KEY = 'rtd-locate-taps';
  const tipSeen = () => { try { return store?.getItem(TIP_KEY) === 'seen'; } catch { return false; } };
  const tapCount = () => { try { return Number(store?.getItem(TAPS_KEY)) || 0; } catch { return 0; } };
  const hideTip = () => { if (tip) tip.hidden = true; };
  const markTipSeen = () => { try { store?.setItem(TIP_KEY, 'seen'); } catch {} };
  const apple = () => { try { return isAppleMobile ? isAppleMobile() : appleMobile(); } catch { return false; } };
  const standaloneMode = () => { try { return standaloneFn ? standaloneFn() : isStandalone(); } catch { return false; } };
  let tapCounted = false;
  const maybeShowTip = () => {
    if (!tip || tipSeen()) return;
    if ((doc ?? globalThis.document)?.documentElement?.classList?.contains('go')) return; // #522 defer in Go, not seen
    if (!apple()) return;
    if (tapCount() < 2) return; // #531: only once Safari has asked again (second tap-visit)
    // #531 standalone home-screen app has no address bar: swap to text true there.
    try {
      const sa = tip.querySelector?.('[data-standalone]'), sf = tip.querySelector?.('[data-safari]');
      if (sa && sf) { const st = standaloneMode(); sa.hidden = !st; sf.hidden = st; }
    } catch {}
    tip.hidden = false; // seen only on dismiss/pagehide below, not at show time
  };
  tipClose?.addEventListener?.('click', () => { markTipSeen(); hideTip(); });
  const geo = () => geolocation ?? globalThis.navigator?.geolocation;
  const perms = () => permissions ?? globalThis.navigator?.permissions;
  let data = null, active = false, suppressClick = false, timer = null, watchId = null, lastCentre = null;
  let centredOnce = false, welcomed = false; // per on-period: centre + pill once (S2/M3), not per fix
  let centredCentre = null; // the centre a locate easeTo actually put the camera on (S3): later fixes must not move this
  let suspended = false, choiceWritten = rememberedOn();
  let centreExtra = {}; // Go (#400): the zoom to take when it asks for the one centring
  let holding = false;  // Go moves the camera itself (one move on entry): the first fix places the dot and does not centre
  let statusTimer = null;
  const say = (text) => {
    if (!status) return;
    status.textContent = text;
    if (statusTimer) clearTimeout(statusTimer);
    if (text) statusTimer = setTimeout(() => { status.textContent = ''; }, statusMs); // transient pills must not sit on the map
  };
  const setButton = () => {
    button.setAttribute('aria-pressed', String(active));
    button.title = active ? 'Show my location (long press, or the off button, turns it off)' : 'Show my location';
    button.setAttribute('aria-label', active ? 'My location shown. Press to centre again. Use Turn off my location, or long press, to turn off' : 'Show my location');
    if (offButton) offButton.hidden = !active;
  };
  // #533 recovery via <geolocation> (Chrome 144+), feature-detected only.
  let recoveryEl = null, recoveryTried = false;
  const hideRecovery = () => { if (recoveryEl) recoveryEl.hidden = true; };
  const ensureRecovery = () => {
    if (recoveryEl || recoveryTried) return recoveryEl;
    recoveryTried = true;
    try {
      const make = createRecovery ?? (() => {
        if (!supportsGeolocationElement()) return null;
        const d = doc ?? globalThis.document; if (!d?.createElement) return null;
        const el = d.createElement('geolocation'); el.id = 'locate-recovery';
        el.setAttribute?.('watch', ''); el.setAttribute?.('accuracymode', 'precise');
        el.textContent = 'Turn location back on';
        return el;
      });
      recoveryEl = make?.() ?? null;
      if (recoveryEl) {
        recoveryEl.hidden = true;
        recoveryEl.addEventListener?.('location', (e) => {
          const el = e?.target ?? recoveryEl; const pos = el.position ?? e?.position;
          if (pos?.coords) { if (!choiceWritten) { remember(true); choiceWritten = true; } hideRecovery(); onPos(pos, true); }
          else say('Location permission denied. The map is unchanged.');
        });
        (recoveryHost ?? button?.parentNode)?.appendChild?.(recoveryEl);
      }
    } catch { recoveryEl = null; }
    return recoveryEl;
  };
  const maybeShowRecovery = () => { const el = ensureRecovery(); if (el) el.hidden = false; };
  const firstLabelId = () => { try { return map.getStyle?.()?.layers?.find((l) => l.type === 'symbol')?.id; } catch { return undefined; } };
  const ensure = () => {
    if (!map.getSource('my-location')) map.addSource('my-location', { type: 'geojson', data: data ?? locateData({ longitude: 0, latitude: 0 }) });
    const beforeId = firstLabelId(); // accuracy fill never washes over labels; the small dot/halo/ring sit on top so they stay visible
    for (const layer of locateLayers(data)) {
      if (map.getLayer(layer.id)) continue;
      const below = layer.id === 'my-location-accuracy' || layer.id === 'my-location-heading';
      map.addLayer(layer, below ? beforeId : undefined);
    }
  };
  const stopWatch = () => { if (watchId !== null) { try { geo()?.clearWatch(watchId); } catch {} watchId = null; } };
  const clearLayers = () => {
    for (const layer of locateLayers(null)) if (map.getLayer(layer.id)) map.removeLayer(layer.id);
    if (map.getSource('my-location')) map.removeSource('my-location');
  };
  const off = (message = '') => {
    holding = false; active = false; suspended = false; choiceWritten = false; data = null; lastCentre = null; centredCentre = null; welcomed = false; centredOnce = false; stopWatch(); remember(false); clearLayers();
    setButton(); say(message);
  };
  const deactivate = (message) => { // permission error: watch stops, choice cleared, map returns to off state
    holding = false; active = false; suspended = false; choiceWritten = false; data = null; lastCentre = null; centredCentre = null; welcomed = false; centredOnce = false; stopWatch(); remember(false); clearLayers(); setButton(); say(message);
  };
  const onPos = (pos, centre) => {
    const { longitude, latitude, accuracy, heading } = pos.coords;
    data = locateData({ longitude, latitude, accuracy, heading });
    active = true;
    if (map.getSource('my-location')) map.getSource('my-location').setData(data); else ensure();
    setButton();
    if (!welcomed) { welcomed = true; say('You are shown as the blue dot.'); } // transient: later fixes must not restart its timer (M3)
    maybeShowTip(); hideRecovery();
    lastCentre = [longitude, latitude];
    onFix?.(); // Go (#400) reads lastCentre; the fix itself goes nowhere else
    // Centre once per activation (S2): later fixes only move the dot, so the
    // rider can pan away. {locate:true} eventData tells main.js this move must
    // never be written to the address/share link (S3 privacy).
    if (centre && !centredOnce && !holding && map.easeTo) { centredOnce = true; centredCentre = [...lastCentre]; map.easeTo({ center: lastCentre, ...centreExtra }, { locate: true }); centreExtra = {}; }
  };
  let startFailed = false;
  const onErr = (err) => {
    if (err?.code === 3 && data) return; // M5: a watch timeout while standing still (we already have a fix) is not fatal
    startFailed = true; // may fire synchronously, before watchPosition returns its id
    const denied = err?.code === 1;
    deactivate(denied ? 'Location permission denied. The map is unchanged.' : 'Location is unavailable right now. The map is unchanged.');
    if (denied) maybeShowRecovery();
  };
  // The one watch for this activation. Re-tapping never starts another.
  const startWatch = (centre = true) => {
    const g = geo();
    if (!g?.watchPosition) { say('Location is not available in this browser.'); return; }
    if (watchId !== null) { if (centre && lastCentre && !centredOnce && map.easeTo) { centredOnce = true; centredCentre = [...lastCentre]; map.easeTo({ center: lastCentre, ...centreExtra }, { locate: true }); centreExtra = {}; } return; }
    if (centre && watchId === null && !tapCounted && apple()) { tapCounted = true; try { store?.setItem(TAPS_KEY, String(tapCount() + 1)); } catch {} }
    if (centre) { centredOnce = false; welcomed = false; } // explicit start only: a suspend/resume restart must not re-centre or re-say the pill (review minor 3)
    startFailed = false;
    const id = g.watchPosition(
      (pos) => { if (!choiceWritten) { remember(true); choiceWritten = true; } onPos(pos, centre); },
      onErr,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
    if (startFailed) { try { g.clearWatch(id); } catch {} return; } // sync error already deactivated: clear the leaked id, allow retry
    watchId = id;
  };
  // Page hide: clear the watch (battery/privacy). Return: resume only if it
  // was on and permission still reads granted (or cannot be queried and we
  // had a live fix this page load).
  const suspend = () => { if (active) { suspended = true; stopWatch(); } };
  const resume = async () => {
    if (!active || !suspended) return;
    suspended = false;
    let state = null;
    try { state = (await perms()?.query?.({ name: 'geolocation' }))?.state ?? null; } catch { state = null; }
    if (!active) return; // turned off while the query was in flight: do not resurrect (review minor 2)
    // 'prompt'/unknown restart is only justified where the query is known to lie:
    // iOS Safari (appleMobile). Elsewhere a truthful prompt waits for a tap.
    if (state !== 'granted' && state !== 'denied' && !(isAppleMobile ? isAppleMobile() : appleMobile())) state = 'denied';
    // M5: iOS Safari reports 'prompt' even with a live grant, so only an
    // explicit 'denied' turns locate off on return. granted/prompt/unknown all
    // restart: this rider had it on with a live fix this page load, and
    // restarting a watch never prompts (permission was already granted to run).
    if (state === 'denied') { active = false; choiceWritten = false; data = null; lastCentre = null; centredCentre = null; welcomed = false; centredOnce = false; remember(false); clearLayers(); setButton(); maybeShowRecovery(); }
    else startWatch(false);
  };
  const docEl = doc ?? globalThis.document;
  docEl?.addEventListener?.('visibilitychange', () => { if (docEl.hidden) suspend(); else void resume(); });
  docEl?.addEventListener?.('pagehide', () => { if (tip && !tip.hidden) markTipSeen(); suspend(); });
  docEl?.addEventListener?.('pageshow', () => { void resume(); });
  // On load: only auto-start when the rider left it on AND permission already
  // reads granted. 'prompt' (incl. iOS Safari, which reports prompt on a fresh
  // load even for a live 24h grant) waits for a tap — never a surprise prompt.
  const ready = (async () => {
    if (!rememberedOn()) return;
    let state = null;
    try { state = (await perms()?.query?.({ name: 'geolocation' }))?.state ?? null; } catch { state = null; }
    if (state === 'granted') startWatch(false);
    else if (state === 'denied') maybeShowRecovery();
  })();
  button.addEventListener('click', () => {
    if (suppressClick) { suppressClick = false; return; }
    holding = false;
    if (active && lastCentre) { centredCentre = [...lastCentre]; map.easeTo?.({ center: lastCentre }, { locate: true }); return; } // explicit re-centre (S2), still never a share-link write (S3)
    startWatch(true);
  });
  button.addEventListener('pointerdown', () => {
    timer = setTimeout(() => { if (active) { suppressClick = true; off('My location is off.'); } }, 600);
  });
  const cancelTimer = () => { if (timer) clearTimeout(timer); timer = null; };
  button.addEventListener('pointerup', cancelTimer);
  button.addEventListener('pointerleave', cancelTimer);
  button.addEventListener('pointercancel', cancelTimer);
  button.addEventListener('contextmenu', (e) => { if (active) { e.preventDefault(); suppressClick = true; off('My location is off.'); } });
  // The keyboard/VoiceOver off control: a real button, reachable without any press-and-hold.
  offButton?.addEventListener?.('click', () => off('My location is off.'));
  setButton();
  return {
    get active() { return active; },
    get lastCentre() { return lastCentre ? [...lastCentre] : null; },
    get centredCentre() { return centredCentre ? [...centredCentre] : null; }, // main.js: never write a view still sitting on this centre (S3)
    ready,
    styleParts() {
      if (!active || !data) return null;
      return { sources: { 'my-location': { type: 'geojson', data } }, layers: locateLayers(data) };
    },
    styleChanged() { if (active) { ensure(); raiseDot(map); } },
    raise: () => raiseDot(map),
    off: () => off(),
    // Go (#400): entering it is the rider's own action, so it may start locate (asks once, like a tap on
    // the button) or, when it is already on, centre once more. Never starts a second watch.
    start({ hold = false, ...extra } = {}) {
      holding = hold; // Go: `start({ hold: true })` asks for location and leaves the camera alone; its later `start({ zoom, padding })` is the one move
      if (hold) { if (!active) startWatch(true); return; }
      if (active && lastCentre) { centredCentre = [...lastCentre]; map.easeTo?.({ center: lastCentre, ...extra }, { locate: true }); return; }
      centreExtra = extra;
      startWatch(true);
    },
    get denied() { return startFailed; },
  };
}
