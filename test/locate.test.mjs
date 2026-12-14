import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initLocate, accuracyRing, headingCone, keyBottomAnchor } from '../public/js/locate.js';

test('key card clears the always-visible locate button even when locate is off (#386 follow-up)', () => {
  // Production 4ba7f182, phone z14: the off-state locate circle covered the
  // first route numbers of the "15TH & 17TH ST" key card. The button is
  // rendered (and occupies space above #steps) whether pressed or not, so
  // the key's bottom anchor must clear its top in BOTH states.
  const stepsTop = 700, locateTop = 648; // locate sits 8px above steps, 44px tall
  assert.equal(keyBottomAnchor({ on: false, locateTop, stepsTop }), locateTop);
  assert.equal(keyBottomAnchor({ on: true, locateTop, stepsTop }), locateTop);
  // status pill, when showing beside/above the button, must also be cleared
  assert.equal(keyBottomAnchor({ on: false, locateTop, statusTop: 620, stepsTop }), 620);
  // no locate button in this slot (e.g. bottom-right): anchor is the steps
  assert.equal(keyBottomAnchor({ on: false, locateTop: null, stepsTop }), stepsTop);
});

function fakeMap() {
  const sources = new Map(), layers = new Map();
  return {
    sources, layers, centred: null, centres: [], easeOpts: [], addedBefore: [],
    getStyle: () => ({ layers: [{ id: 'place-labels', type: 'symbol' }] }),
    getSource: (id) => sources.get(id),
    addSource(id, s) { sources.set(id, { ...s, data: s.data, setData(d) { this.data = d; } }); },
    removeSource(id) { sources.delete(id); },
    getLayer: (id) => layers.get(id),
    addLayer(l, before) { layers.set(l.id, l); this.addedBefore.push([l.id, before]); },
    removeLayer(id) { layers.delete(id); },
    easeTo(o, opts) { this.centred = o; this.centres.push(o); this.easeOpts.push(opts); },
    getZoom: () => 12,
  };
}
function fakeButton() {
  const listeners = new Map(), attrs = new Map();
  return {
    title: '', attrs, listeners,
    setAttribute(k, v) { attrs.set(k, v); },
    addEventListener(n, f) { listeners.set(n, f); },
    emit(n, e = {}) { listeners.get(n)?.(e); },
    click() { listeners.get('click')?.({}); },
  };
}
function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial)); const writes = [];
  return { writes, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { writes.push([k, v]); m.set(k, v); } };
}
function fakeGeo({ deny = false } = {}) {
  const g = { watches: 0, cleared: 0, gets: 0, ok: null, err: null,
    getCurrentPosition() { g.gets++; },
    watchPosition(ok, err) { g.watches++; g.ok = ok; g.err = err; if (deny) err({ code: 1 }); else ok({ coords: { longitude: -104.99, latitude: 39.75, accuracy: 25, heading: 90 } }); return 7; },
    clearWatch() { g.cleared++; } };
  return g;
}
const perms = (state) => ({ query: async () => ({ state }) });
function fakeRecovery() {
  const listeners=new Map(); const el={hidden:true, attrs:new Map(), textContent:'',
    setAttribute(k,v){el.attrs.set(k,v)}, addEventListener(n,f){listeners.set(n,f)},
    emit(n,e={}){listeners.get(n)?.(e)}, appendChild(){}};
  el.emitLocation=(pos)=>{ el.position=pos; listeners.get('location')?.({target:el}); };
  return el;
}

test('browser is never asked until the tap, and no location leaves the page', async (t) => {
  const fetches = []; const origFetch = globalThis.fetch;
  globalThis.fetch = (...a) => { fetches.push(a); return origFetch?.(...a); };
  t.after(() => { globalThis.fetch = origFetch; });
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), status = { textContent: '' }, storage = fakeStorage();
  const view = initLocate(map, { button, status, geolocation: geo, permissions: perms('prompt'), storage });
  await view.ready;
  assert.equal(geo.watches + geo.gets, 0, 'init must not ask');
  assert.equal(map.centred, null);
  assert.equal(map.layers.size + map.sources.size, 0, 'off = unchanged');
  button.click();
  assert.equal(geo.watches, 1, 'one watchPosition');
  assert.equal(fetches.length, 0, 'no fetch around locate');
  assert.deepEqual(map.centred, { center: [-104.99, 39.75] });
  assert.equal(button.attrs.get('aria-pressed'), 'true');
  const data = map.getSource('my-location').data;
  assert.equal(data.features.length, 3);
  // second tap re-centres on the last fix WITHOUT asking again / new watch
  button.click();
  assert.equal(geo.watches, 1, 're-centre starts no second watch');
  assert.equal(geo.gets, 0, 'never getCurrentPosition');
  assert.equal(map.centres.length, 2);
  assert.equal(fetches.length, 0);
  // only the on/off choice is stored, never coordinates
  assert.ok(storage.writes.length >= 1 && storage.writes.every(([k, v]) => k === 'rtd-locate-choice' && (v === 'on' || v === 'off')), JSON.stringify(storage.writes));
});

test('#522: Go hold, entry move armed while the prompt is pending, late first fix centres with Go zoom', async () => {
  // watchPosition stays pending (the rider has not answered iOS yet)
  const geo = { watches: 0, ok: null, err: null,
    watchPosition(ok, err) { geo.watches++; geo.ok = ok; geo.err = err; return 3; }, clearWatch() {} };
  const map = fakeMap(), button = fakeButton();
  const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('prompt'), storage: fakeStorage(), doc: fakeDoc() });
  await view.ready;
  view.start({ hold: true }); // Go asks; camera untouched until Go moves it
  assert.equal(map.centres.length, 0);
  view.start({ zoom: 14.5, padding: { top: 8, bottom: 0, left: 0, right: 0 } }); // entry wait ran out: arm, no second watch
  assert.equal(geo.watches, 1, 'arming starts no second watch');
  assert.equal(map.centres.length, 0, 'still no fix, still no move');
  geo.ok({ coords: { longitude: -104.99, latitude: 39.75, accuracy: 25, heading: null } }); // slow first grant lands
  assert.deepEqual(map.centres.at(-1).center, [-104.99, 39.75], 'late fix centres on the rider');
  assert.equal(map.centres.at(-1).zoom, 14.5, 'at Go\'s zoom');
});

test('on load with prompt state: geolocation is NOT called even if rider left it on', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton();
  const storage = fakeStorage({ 'rtd-locate-choice': 'on' });
  const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('prompt'), storage });
  await view.ready;
  assert.equal(geo.watches + geo.gets, 0, 'prompt on load must wait for a tap');
  assert.equal(view.active, false);
  assert.equal(map.layers.size + map.sources.size, 0);
});

test('on load with granted state and choice on: watch starts, dot shows, no prompt possible', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton();
  const storage = fakeStorage({ 'rtd-locate-choice': 'on' });
  const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('granted'), storage });
  await view.ready;
  assert.equal(geo.watches, 1);
  assert.equal(view.active, true);
  assert.ok(map.getSource('my-location'), 'dot layer present from load');
  assert.equal(map.centred, null, 'auto-start does not yank the camera');
});

test('on load with granted state but choice off: nothing is asked', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton();
  const storage = fakeStorage({ 'rtd-locate-choice': 'off' });
  const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('granted'), storage });
  await view.ready;
  assert.equal(geo.watches + geo.gets, 0);
});

test('denied permission leaves the map unchanged and says so', async () => {
  const geo = fakeGeo({ deny: true }), map = fakeMap(), button = fakeButton(), status = { textContent: '' };
  const view = initLocate(map, { button, status, geolocation: geo, permissions: perms('prompt'), storage: fakeStorage() });
  await view.ready;
  button.click();
  assert.match(status.textContent, /denied.*map is unchanged/i);
  assert.equal(map.centred, null);
  assert.equal(map.layers.size + map.sources.size, 0);
  assert.equal(view.active, false);
  assert.equal(button.attrs.get('aria-pressed'), 'false');
});

test('long press turns locate off, clears the one watch, remembers off', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), status = { textContent: '' }, storage = fakeStorage();
  const view = initLocate(map, { button, status, geolocation: geo, permissions: perms('prompt'), storage });
  await view.ready;
  button.click();
  assert.equal(view.active, true);
  button.emit('pointerdown');
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(view.active, false);
  assert.equal(geo.cleared, 1);
  assert.equal(storage.writes.at(-1)[1], 'off');
  assert.equal(map.sources.size, 0);
  button.emit('pointerup');
});

test('unavailable geolocation says so and changes nothing', async () => {
  const map = fakeMap(), button = fakeButton(), status = { textContent: '' };
  const view = initLocate(map, { button, status, geolocation: undefined, permissions: perms('granted'), storage: fakeStorage() });
  await view.ready;
  button.click();
  assert.match(status.textContent, /not available|unavailable/i);
  assert.equal(map.layers.size + map.sources.size, 0);
});

test('locate.js sends nothing and stores no coordinates; geometry sane', () => {
  const src = readFileSync(new URL('../public/js/locate.js', import.meta.url), 'utf8');
  for (const bad of [/sessionStorage/, /fetch\(/, /sendBeacon/, /XMLHttpRequest/, /new WebSocket/, /console\.(log|warn|error)/]) {
    assert.doesNotMatch(src, bad, `locate.js must not contain ${bad}`);
  }
  assert.doesNotMatch(src, /setItem\([^)]*(longitude|latitude|coords)/i, 'never store coordinates');
  const ring = accuracyRing(-104.99, 39.75, 25);
  for (const [lon, lat] of ring) assert.ok(Math.abs(lon + 104.99) < 0.001 && Math.abs(lat - 39.75) < 0.001);
  assert.equal(headingCone(-104.99, 39.75, null, 10), null);
  assert.ok(headingCone(-104.99, 39.75, 90, 10).length > 3);
  assert.match(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'), /id="locate-toggle"/);
});

test('iOS tip (#531): no tip on first visit, tip on second tap-visit, seen only on dismiss or pagehide', async () => {
  const storage = fakeStorage();
  const mk = () => {
    const geo=fakeGeo(), map=fakeMap(), button=fakeButton(), tip={hidden:true}, tipClose=fakeButton(), doc=fakeDoc();
    const view=initLocate(map,{button,status:{textContent:''},tip,tipClose,isAppleMobile:()=>true,geolocation:geo,permissions:perms('prompt'),storage,doc});
    return {view,button,tip,tipClose,doc,geo};
  };
  const a=mk(); await a.view.ready; a.button.click();
  assert.equal(a.tip.hidden,true,'no tip on first visit fix');
  assert.equal(storage.getItem('rtd-locate-taps'),'1');
  const b=mk(); await b.view.ready; b.button.click();
  assert.equal(b.tip.hidden,false,'tip on second visit');
  assert.equal(storage.getItem('rtd-locate-tip'),null,'not seen at show time');
  b.doc.emit('pagehide');
  assert.equal(storage.getItem('rtd-locate-tip'),'seen','seen on pagehide while visible');
  const c=mk(); await c.view.ready; c.button.click();
  assert.equal(c.tip.hidden,true,'never again after seen');
});

test('iOS tip (#531): standalone uses home-screen text, never address-bar steps', async () => {
  const storage=fakeStorage({'rtd-locate-taps':'1'});
  const spans={'[data-safari]':{hidden:false},'[data-standalone]':{hidden:true}};
  const tip={hidden:true, querySelector:(q)=>spans[q]??null};
  const geo=fakeGeo(), map=fakeMap(), button=fakeButton();
  const view=initLocate(map,{button,status:{textContent:''},tip,tipClose:fakeButton(),isAppleMobile:()=>true,isStandalone:()=>true,geolocation:geo,permissions:perms('prompt'),storage,doc:fakeDoc()});
  await view.ready; button.click();
  assert.equal(tip.hidden,false);
  assert.equal(spans['[data-standalone]'].hidden,false,'standalone text shown');
  assert.equal(spans['[data-safari]'].hidden,true,'address-bar text hidden');
});

test('iOS tip (#531): auto-start and resume do not bump the tap counter', async () => {
  const storage=fakeStorage({'rtd-locate-choice':'on'});
  const geo=fakeGeo(), map=fakeMap(), button=fakeButton(), doc=fakeDoc(), tip={hidden:true};
  const view=initLocate(map,{button,status:{textContent:''},tip,tipClose:fakeButton(),isAppleMobile:()=>true,geolocation:geo,permissions:perms('granted'),storage,doc});
  await view.ready;
  assert.equal(storage.getItem('rtd-locate-taps'),null,'auto-start no bump');
  doc.hidden=true; doc.emit('visibilitychange'); doc.hidden=false; doc.emit('visibilitychange');
  await new Promise(setImmediate); await new Promise(setImmediate);
  assert.equal(storage.getItem('rtd-locate-taps'),null,'resume no bump');
});

test('iOS tip: never shows on other browsers, nor when already seen, nor repeatedly', async () => {
  for (const [apple, initial] of [[false, {}], [true, { 'rtd-locate-tip': 'seen' }]]) {
    const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), storage = fakeStorage(initial);
    const tip = { hidden: true };
    const view = initLocate(map, { button, status: { textContent: '' }, tip, tipClose: fakeButton(), isAppleMobile: () => apple, geolocation: geo, permissions: perms('prompt'), storage });
    await view.ready;
    button.click(); // success
    assert.equal(tip.hidden, true, `apple=${apple} initial=${JSON.stringify(initial)}`);
  }
  // not repeatedly: second fix within same page does not re-add writes beyond choice
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), storage = fakeStorage();
  const tip = { hidden: true };
  const view = initLocate(map, { button, status: { textContent: '' }, tip, tipClose: fakeButton(), isAppleMobile: () => true, geolocation: geo, permissions: perms('prompt'), storage });
  await view.ready;
  button.click();
  const before = storage.writes.filter(([k]) => k === 'rtd-locate-tip').length;
  geo.ok({ coords: { longitude: -104.99, latitude: 39.75, accuracy: 20, heading: null } });
  assert.equal(storage.writes.filter(([k]) => k === 'rtd-locate-tip').length, before, 'tip written only on dismiss, not per fix');
});

test('tip text matches the verified iOS path exactly', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /To stop iPhone asking each time: open the page menu in the address bar, Website Settings, Location, Allow\./); assert.match(html, /data-standalone/); assert.match(html, /home-screen app/);
});

test('remembered-on + granted auto-starts with no prompt (on load)', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton();
  const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('granted'), storage: fakeStorage({ 'rtd-locate-choice': 'on' }) });
  await view.ready;
  assert.equal(geo.watches, 1, 'watch started silently');
  assert.equal(geo.gets, 0);
  assert.equal(view.active, true);
});

function fakeDoc() {
  const listeners = new Map();
  const classes = new Set();
  return { hidden: false, listeners, classes,
    documentElement: { classList: { contains: (c) => classes.has(c), add: (c) => classes.add(c), remove: (c) => classes.delete(c) } },
    addEventListener(n, f) { listeners.set(n, f); },
    emit(n) { listeners.get(n)?.({}); } };
}

test('#522: iOS tip is deferred while Go is on (it would cover the rider dot), shown after on the next fix', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), storage = fakeStorage({'rtd-locate-taps':'1'}), doc = fakeDoc();
  const tip = { hidden: true };
  const view = initLocate(map, { button, status: { textContent: '' }, tip, tipClose: fakeButton(), isAppleMobile: () => true, geolocation: geo, permissions: perms('prompt'), storage, doc });
  await view.ready;
  doc.classes.add('go');
  button.click();
  assert.equal(tip.hidden, true, 'no tip over the rider in Go');
  assert.equal(storage.getItem('rtd-locate-tip'), null, 'not marked seen: it still gets its one showing');
  doc.classes.delete('go');
  geo.ok({ coords: { longitude: -104.99, latitude: 39.75, accuracy: 20, heading: null } });
  assert.equal(tip.hidden, false, 'shown on the next fix once Go is off');
});

test('keyboard/VoiceOver off: the off button turns it off and hides itself', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), offButton = fakeButton(), storage = fakeStorage();
  const view = initLocate(map, { button, offButton, status: { textContent: '' }, geolocation: geo, permissions: perms('granted'), storage, doc: fakeDoc() });
  await view.ready;
  assert.equal(offButton.hidden, true, 'off hidden while off');
  button.click();
  assert.equal(view.active, true);
  assert.equal(offButton.hidden, false, 'off shown while on');
  assert.match(button.attrs.get('aria-label'), /Turn off my location/);
  offButton.click(); // a plain click (keyboard Enter/Space produce this, no pointerdown)
  assert.equal(view.active, false);
  assert.equal(offButton.hidden, true);
  assert.equal(geo.cleared, 1);
  assert.equal(map.sources.size, 0);
});

test('page hide clears the watch; return resumes it only when still granted', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), doc = fakeDoc();
  const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('granted'), storage: fakeStorage(), doc });
  await view.ready;
  button.click();
  assert.equal(geo.watches, 1);
  doc.hidden = true; doc.emit('visibilitychange');
  assert.equal(geo.cleared, 1, 'watch cleared on hide');
  doc.hidden = false; doc.emit('visibilitychange');
  await new Promise(setImmediate); await new Promise(setImmediate);
  assert.equal(geo.watches, 2, 'watch resumed on return');
  // pagehide also suspends
  doc.emit('pagehide');
  assert.equal(geo.cleared, 2, 'watch cleared on pagehide');
  doc.emit('pageshow');
  await new Promise(setImmediate); await new Promise(setImmediate);
  assert.equal(geo.watches, 3, 'watch resumed on pageshow');
});

test('sync error callback: leaked watch id is cleared and a retry can start', async () => {
  const geo = fakeGeo({ deny: true }), map = fakeMap(), button = fakeButton(), status = { textContent: '' };
  const view = initLocate(map, { button, status, geolocation: geo, permissions: perms('prompt'), storage: fakeStorage(), doc: fakeDoc() });
  await view.ready;
  button.click();
  assert.equal(view.active, false);
  assert.equal(geo.cleared, 1, 'sync-denied watch id cleared after assignment');
  geo.deny = false;
  // fakeGeo captured deny at call time via closure over param; swap behaviour by new watch:
  geo.watchPosition = (ok) => { geo.watches++; ok({ coords: { longitude: -104.99, latitude: 39.75, accuracy: 20, heading: null } }); return 9; };
  button.click();
  assert.equal(view.active, true, 'retry after denial starts a fresh watch');
  assert.equal(map.sources.size, 1);
});

test('choice is written once per activation, not per fix; error clears the choice', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), storage = fakeStorage();
  const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('prompt'), storage, doc: fakeDoc() });
  await view.ready;
  button.click();
  geo.ok({ coords: { longitude: -105, latitude: 39.74, accuracy: 20, heading: null } });
  geo.ok({ coords: { longitude: -105.01, latitude: 39.73, accuracy: 20, heading: null } });
  const onWrites = storage.writes.filter(([k, v]) => k === 'rtd-locate-choice' && v === 'on');
  assert.equal(onWrites.length, 1, 'one write for many fixes');
  geo.err({ code: 1 });
  assert.equal(storage.writes.at(-1)[1], 'off', 'error path remembers off');
  assert.equal(view.active, false);
});

test('accuracy fill is added below the first label layer; dot layers sit on top', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton();
  const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('prompt'), storage: fakeStorage(), doc: fakeDoc() });
  await view.ready;
  button.click();
  assert.ok(map.addedBefore.length > 0);
  const byId = Object.fromEntries(map.addedBefore);
  assert.equal(byId['my-location-accuracy'], 'place-labels', 'fill below labels');
  assert.equal(byId['my-location-heading'], 'place-labels', 'heading below labels');
  assert.equal(byId['my-location-dot'], undefined, 'dot on top so labels/roads cannot paint it out');
  assert.ok(map.addedBefore.findIndex(([id]) => id === 'my-location-halo') < map.addedBefore.findIndex(([id]) => id === 'my-location-dot'), 'halo under dot');
});

test('resume on return: prompt/unknown restart (iOS reports prompt with a live grant, M5), denied turns off', async () => {
  for (const state of ['prompt', 'granted']) {
    const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), doc = fakeDoc();
    const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms(state), isAppleMobile: () => true, storage: fakeStorage(), doc });
    await view.ready;
    button.click();
    assert.equal(view.active, true);
    const watches = geo.watches;
    doc.hidden = true; doc.emit('visibilitychange');
    doc.hidden = false; doc.emit('visibilitychange');
    await new Promise(setImmediate); await new Promise(setImmediate);
    assert.equal(geo.watches, watches + 1, `${state}: watch restarted on return`);
    assert.equal(view.active, true, `${state}: locate stays on`);
  }
  // denied: explicitly off, choice forgotten
  {
    const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), doc = fakeDoc(), storage = fakeStorage();
    const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('denied'), storage, doc });
    await view.ready; button.click();
    const watches = geo.watches;
    doc.hidden = true; doc.emit('visibilitychange');
    doc.hidden = false; doc.emit('visibilitychange');
    await new Promise(setImmediate); await new Promise(setImmediate);
    assert.equal(geo.watches, watches, 'denied: no restart');
    assert.equal(view.active, false, 'denied: locate off');
    assert.equal(storage.writes.at(-1)[1], 'off');
  }
  // unknown: permissions API missing entirely -> had a live fix, restart
  {
    const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), doc = fakeDoc();
    const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: undefined, storage: fakeStorage(), doc });
    await view.ready; button.click();
    const watches = geo.watches;
    doc.hidden = true; doc.emit('visibilitychange');
    doc.hidden = false; doc.emit('visibilitychange');
    await new Promise(setImmediate); await new Promise(setImmediate);
    // Non-Apple with no queryable permission state: a truthful device waits for a tap.
    assert.equal(geo.watches, watches, 'unknown non-Apple: no restart without a tap');
    assert.equal(view.active, false);
  }
});

test('S2: centres once per activation, later fixes do not pull the camera back; re-centre tap centres again', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton();
  const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('prompt'), storage: fakeStorage(), doc: fakeDoc() });
  await view.ready; button.click();
  assert.equal(map.centres.length, 1, 'first fix centres');
  geo.ok({ coords: { longitude: -105.5, latitude: 39.1, accuracy: 20, heading: null } });
  geo.ok({ coords: { longitude: -106, latitude: 39.2, accuracy: 20, heading: null } });
  assert.equal(map.centres.length, 1, 'later fixes never re-centre: rider can pan away');
  button.click(); // explicit re-centre
  assert.equal(map.centres.length, 2, 'explicit tap re-centres');
  assert.deepEqual(map.centres.at(-1), { center: [-106, 39.2] });
});

test('S3 privacy: every locate-driven camera move is marked {locate:true} and main.js never writes it to the address', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton();
  const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('prompt'), storage: fakeStorage(), doc: fakeDoc() });
  await view.ready; button.click();
  geo.ok({ coords: { longitude: -105.5, latitude: 39.1, accuracy: 20, heading: null } });
  button.click(); // explicit re-centre
  assert.ok(map.easeOpts.length >= 2 && map.easeOpts.every((o) => o?.locate === true), `all locate moves marked: ${JSON.stringify(map.easeOpts)}`);
  assert.deepEqual(view.lastCentre, [-105.5, 39.1], 'main.js can recognise (and suppress) a centre that is still the rider position');
  // The address writer: a locate moveend returns before any history/location write, and a
  // camera still sitting on the blue dot is likewise never written. No coordinate from a
  // locate-driven move can reach location.href/history.replaceState/pushState via remember().
  const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  const remember = main.slice(main.indexOf('function remember('), main.indexOf("map.on('moveend', remember)"));
  assert.match(remember, /if \(e\?\.locate\) return;/, 'locate moveend skipped before any write');
  assert.ok(remember.indexOf('e?.locate') < remember.indexOf('replaceState'), 'guard precedes replaceState');
  assert.match(remember, /centredCentre/, 'own-centre guard present');
  assert.ok(remember.indexOf('centredCentre') < remember.indexOf('replaceState'), 'own-centre guard precedes replaceState');
  const locateSrc = readFileSync(new URL('../public/js/locate.js', import.meta.url), 'utf8');
  assert.doesNotMatch(locateSrc, /location\.|history\.|replaceState|pushState/, 'locate.js itself never touches the address/history');
});

test('S3 review regression: fix A centres, fix B arrives, camera centre (A) is remembered as centredCentre and never advances to B', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton();
  const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('prompt'), storage: fakeStorage(), doc: fakeDoc() });
  await view.ready; button.click(); // fix A (-104.99,39.75) centres the camera
  assert.deepEqual(view.centredCentre, [-104.99, 39.75]);
  geo.ok({ coords: { longitude: -105.5, latitude: 39.1, accuracy: 20, heading: null } }); // fix B: dot moves, camera stays on A
  assert.deepEqual(view.lastCentre, [-105.5, 39.1], 'latest fix advanced (dot follows)');
  assert.deepEqual(view.centredCentre, [-104.99, 39.75], 'centredCentre stays on A, so main.js suppresses any zoom/pick write at A');
  assert.equal(map.centres.length, 1);
  button.click(); // explicit re-centre onto B
  assert.deepEqual(view.centredCentre, [-105.5, 39.1], 'explicit re-centre moves centredCentre to B');
});

test('M5 review minor: turning locate off while the resume permission query is in flight is not undone', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), doc = fakeDoc(), offButton = fakeButton();
  let resolveQuery; const slowPerms = { query: () => new Promise((res) => { resolveQuery = res; }) };
  const view = initLocate(map, { button, offButton, status: { textContent: '' }, geolocation: geo, permissions: slowPerms, storage: fakeStorage(), doc });
  await view.ready; button.click(); assert.equal(view.active, true);
  doc.hidden = true; doc.emit('visibilitychange');
  doc.hidden = false; doc.emit('visibilitychange'); // resume now awaits the query
  offButton.click(); // rider turns it off during the await
  assert.equal(view.active, false);
  resolveQuery({ state: 'granted' });
  await new Promise(setImmediate); await new Promise(setImmediate);
  assert.equal(view.active, false, 'resume did not resurrect locate');
  assert.equal(geo.watches, 1, 'no new watch started');
});

test('M3: pill is said once per activation; fixes arriving later do not restart its fade timer', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), status = { textContent: '' };
  const view = initLocate(map, { button, status, statusMs: 40, geolocation: geo, permissions: perms('prompt'), storage: fakeStorage(), doc: fakeDoc() });
  await view.ready; button.click(); // fix 1 says the pill, timer 40ms
  assert.equal(status.textContent, 'You are shown as the blue dot.');
  for (let i = 0; i < 4; i++) { await new Promise((r) => setTimeout(r, 20)); geo.ok({ coords: { longitude: -105, latitude: 39.74, accuracy: 20, heading: null } }); }
  // ~80ms after the first fix, fixes kept arriving; without the fix the timer would
  // have been restarted at ~80ms and the pill would still show at +60ms from start.
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(status.textContent, '', 'pill faded on the original timer despite later fixes');
});

test('M5: a watch TIMEOUT (code 3) after a live fix does not turn locate off', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), storage = fakeStorage();
  const view = initLocate(map, { button, status: { textContent: '' }, geolocation: geo, permissions: perms('prompt'), storage, doc: fakeDoc() });
  await view.ready; button.click();
  assert.equal(view.active, true);
  geo.err({ code: 3 });
  assert.equal(view.active, true, 'still on after stationary timeout');
  assert.equal(geo.cleared, 0, 'watch not cleared');
  geo.ok({ coords: { longitude: -105, latitude: 39.74, accuracy: 20, heading: null } });
  assert.equal(view.active, true, 'later fixes still arrive');
});

test('tip undismissed in a session that ends without pagehide may return next session (#531)', async () => {
  const storage = fakeStorage({'rtd-locate-taps':'1'});
  const mk = () => {
    const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), tip = { hidden: true };
    const view = initLocate(map, { button, status: { textContent: '' }, tip, tipClose: fakeButton(), isAppleMobile: () => true, geolocation: geo, permissions: perms('prompt'), storage, doc: fakeDoc() });
    return { view, button, tip };
  };
  const a = mk(); await a.view.ready; a.button.click();
  assert.equal(a.tip.hidden, false);
  const b = mk(); await b.view.ready; b.button.click();
  assert.equal(b.tip.hidden, false, 'second session: tip may show again until dismiss/pagehide marks seen');
});

test('status pill is transient: it clears itself so it never sits on the map', async () => {
  const geo = fakeGeo(), map = fakeMap(), button = fakeButton(), status = { textContent: '' };
  const view = initLocate(map, { button, status, statusMs: 30, geolocation: geo, permissions: perms('prompt'), storage: fakeStorage(), doc: fakeDoc() });
  await view.ready;
  button.click();
  assert.equal(status.textContent, 'You are shown as the blue dot.');
  await new Promise((r) => setTimeout(r, 70));
  assert.equal(status.textContent, '', 'pill cleared after the delay');
});

test('off control is a compact corner button in the page (not a wide pill over the map)', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="locate-wrap"/);
  assert.match(html, /id="locate-off"[^>]*aria-label="Turn off my location"/);
  assert.match(html, /#locate-off \{[^}]*width: 26px/);
});

test('key legend anchor: locate button always visible, so off and on both clear it; tip raises it further', () => {
  // #386 follow-up (prod 4ba7f182): the off-state circle covered key numbers.
  // Stock put the key 12px above #steps, but the locate button occupies the
  // strip above #steps in both states, so the anchor must clear it always.
  assert.equal(keyBottomAnchor({ on: false, tipVisible: false, locateTop: 600, tipTop: 500, stepsTop: 700 }), 600, 'off: still clears the visible locate button');
  assert.equal(keyBottomAnchor({ on: true, tipVisible: false, locateTop: 600, tipTop: 500, stepsTop: 700 }), 600, 'on: clears locate button');
  assert.equal(keyBottomAnchor({ on: true, tipVisible: true, locateTop: 600, tipTop: 500, stepsTop: 700 }), 500, 'tip visible: clears tip too');
  assert.equal(keyBottomAnchor({ on: false, tipVisible: true, locateTop: 600, tipTop: 500, stepsTop: 700 }), 500, 'tip alone still raises anchor');
  // wiring: main.js must use the helper with the off-state inputs, not an unconditional locate top
  const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  assert.match(main, /keyBottomAnchor\(\{/);
  assert.match(main, /#locate-toggle/);
  assert.match(main, /#locate-status/);
});

test('rendered geometry: key bottom clears button, off-button protrusion and pill at phone size (derived from index.html CSS)', () => {
  // Rect-level check (PR #394 review): derive the real tops from the shipped
  // CSS at a 390x844 viewport, then assert the placed key bottom (anchor-12,
  // the gap slotRect uses) sits above every locate-stack element, off and on.
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const cssNum = (sel, prop) => {
    const m = html.match(new RegExp(`${sel} \\{[^}]*${prop}:[^;]*?([0-9.]+)px`));
    assert.ok(m, `${sel} ${prop} in index.html`);
    return Number(m[1]);
  };
  const H = 844;
  const stepsTop = H - cssNum('#steps', 'bottom') - 44;
  const locateTop = H - cssNum('#locate-wrap', 'bottom') - 44;
  const offTop = locateTop - Math.abs(cssNum('#locate-off', 'top')); // top:-10px protrusion
  const statusTop = H - cssNum('#locate-status', 'bottom') - 34; // pill height approx from padding/font; top only gets higher if taller, anchor uses measured rect in prod
  const statusElBottom = H - cssNum('#locate-status', 'bottom');
  // main.js must feed the off-button top and observe the pill/tip/off changes
  const main = readFileSync(new URL('../public/js/sheets/main.js', import.meta.url), 'utf8');
  assert.match(main, /#locate-off/);
  assert.match(main, /MutationObserver[\s\S]*#locate-status/);
  const keyBottom = (extra) => keyBottomAnchor({ locateTop: Math.min(locateTop, ...(extra.off ? [offTop] : [])), statusTop: extra.status ? statusTop : null, stepsTop }) - 12;
  assert.ok(keyBottom({}) <= locateTop - 12, 'off: key clears the circle by the 12px gap');
  assert.ok(keyBottom({ off: true }) <= offTop - 12, 'on: key clears the protruding off button by 12px, not 2px');
  assert.ok(keyBottom({ off: true, status: true }) <= statusTop - 12, 'pill showing: key clears it');
  assert.ok(statusElBottom > locateTop, 'pill overlaps the button strip when shown (why it must be cleared)');
});

test('#533: denied shows <geolocation> recovery; its position runs normal fix path and hides it', async () => {
  const rec=fakeRecovery(), geo=fakeGeo({deny:true}), map=fakeMap(), button=fakeButton(), status={textContent:''};
  const view=initLocate(map,{button,status,geolocation:geo,permissions:perms('prompt'),storage:fakeStorage(),doc:fakeDoc(),createRecovery:()=>rec});
  await view.ready; button.click();
  assert.equal(rec.hidden,false,'recovery shown after denied');
  rec.emitLocation({coords:{longitude:-104.99,latitude:39.75,accuracy:25,heading:90}});
  assert.equal(view.active,true); assert.ok(map.getSource('my-location'),'dot shown');
  assert.equal(map.centres.length,1,'centred once'); assert.equal(rec.hidden,true,'recovery hidden after fix');
});
test('#533: without <geolocation> support nothing new appears', async () => {
  const geo=fakeGeo({deny:true}), map=fakeMap(), button=fakeButton(), status={textContent:''};
  const view=initLocate(map,{button,status,geolocation:geo,permissions:perms('prompt'),storage:fakeStorage(),doc:fakeDoc(),createRecovery:()=>null});
  await view.ready; button.click();
  assert.equal(view.active,false); assert.match(status.textContent,/denied/);
});
test('#533: permission query denied on load shows recovery', async () => {
  const rec=fakeRecovery(), geo=fakeGeo(), map=fakeMap(), button=fakeButton();
  const view=initLocate(map,{button,status:{textContent:''},geolocation:geo,permissions:perms('denied'),storage:fakeStorage({'rtd-locate-choice':'on'}),doc:fakeDoc(),createRecovery:()=>rec});
  await view.ready;
  assert.equal(rec.hidden,false);
});

test('#533: default factory tags the element locate-recovery (CSS/observer hook)', () => {
  const src=readFileSync(new URL('../public/js/locate.js',import.meta.url),'utf8');
  assert.match(src,/el\.id = 'locate-recovery'/);
});
