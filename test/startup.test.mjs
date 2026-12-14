import test from 'node:test';
import assert from 'node:assert/strict';
import { startupFailure, showStartupFailure, webglSupported, watchWebglContext, isContextLost, isWebglFailure, TOO_OLD, RELOAD, NO_WEBGL, RTD_SITE_URL } from '../public/js/sheets/startup.js';

// The startup module's own parse never fails in Node, so the detection is
// exercised through the error it keys on: a SyntaxError from a dynamic import
// means the browser couldn't parse the map (too old), anything else is transient.
test('a parse failure says the browser is too old to run the map', () => {
  assert.equal(startupFailure(new SyntaxError("Unexpected token '{'")), TOO_OLD);
});

test('a network or runtime failure asks the rider to reload', () => {
  assert.equal(startupFailure(new TypeError('Failed to fetch dynamically imported module')), RELOAD);
  assert.equal(startupFailure(new Error('Could not start')), RELOAD);
  assert.equal(startupFailure(new Error('Could not start'), true), RELOAD);
});

// #548: without WebGL the old message asked for a reload, which cannot give a
// browser a graphics context it does not have. MapLibre's failure is a
// GPUInitializationError naming WebGL2 (its _setupPainter, when getContext
// returns null in a browser with WebGL disabled or absent).
const gpuError = () => {
  const error = new Error('WebGL2 is required to display this map. We are sorry, but it seems that your browser does not support WebGL2, a technology for rendering 3D graphics on the web.');
  error.name = 'GPUInitializationError';
  return error;
};

test('a WebGL creation failure says the map needs WebGL, not that a reload will help', () => {
  assert.equal(isWebglFailure(gpuError()), true);
  assert.equal(startupFailure(gpuError()), NO_WEBGL);
  assert.equal(startupFailure(new Error('Error creating WebGL context.')), NO_WEBGL);
  assert.equal(startupFailure(new Error('Failed to initialize WebGL')), NO_WEBGL);
  assert.match(NO_WEBGL, /needs WebGL \(graphics acceleration\)/);
  assert.match(NO_WEBGL, /Reloading will not fix that/);
  assert.doesNotMatch(NO_WEBGL, /Reload the page/);
  assert.notEqual(NO_WEBGL, RELOAD);
});

test('a failed WebGL probe settles an unnamed failure as no-WebGL', () => {
  assert.equal(startupFailure(new Error('Could not start'), false), NO_WEBGL);
  // A parse failure still wins: the browser is too old whatever its graphics.
  assert.equal(startupFailure(new SyntaxError("Unexpected token '{'"), false), TOO_OLD);
});

// The opposite case (#548): a context lost mid-session, after the map was
// drawing. The browser has WebGL, so the reload advice stays — even though
// the words name WebGL.
test('a context lost mid-session keeps the reload advice', () => {
  const lost = new Error('WebGL context lost');
  assert.equal(isContextLost(lost), true);
  assert.equal(isWebglFailure(lost), false);
  assert.equal(startupFailure(lost), RELOAD);
  assert.equal(startupFailure({ type: 'webglcontextlost' }), RELOAD);
  assert.equal(startupFailure(lost, false), RELOAD);
});

test('the WebGL probe reads a fresh canvas and releases it', () => {
  assert.equal(webglSupported(() => ({ getContext: () => null })), false);
  assert.equal(webglSupported(() => ({ getContext: () => { throw new Error('no context'); } })), false);
  let lost = false;
  const gl = { getExtension: (name) => (name === 'WEBGL_lose_context' ? { loseContext: () => { lost = true; } } : null) };
  assert.equal(webglSupported(() => ({ getContext: (kind) => (kind === 'webgl2' ? gl : null) })), true);
  assert.equal(lost, true);
  assert.equal(webglSupported(() => ({ getContext: () => ({}) })), true);
});

// The no-WebGL message offers what still works: RTD's own schedules, linked.
// The host is the one the build already reads RTD's feed from (no network fact).
test('the no-WebGL message links to RTD’s site with the message’s own words', () => {
  assert.equal(RTD_SITE_URL, 'https://www.rtd-denver.com/');
  const link = {};
  const el = {
    textContent: 'Loading…', parts: null,
    ownerDocument: { createElement: () => link },
    append(...parts) { this.parts = parts; },
  };
  assert.equal(showStartupFailure(el, gpuError()), NO_WEBGL);
  assert.equal(link.href, RTD_SITE_URL);
  assert.equal(link.textContent, 'rtd-denver.com');
  assert.equal(el.parts.map((p) => (typeof p === 'string' ? p : p.textContent)).join(''), NO_WEBGL);
  // Other failures stay plain text in the loading line.
  const plain = { textContent: '', append() { throw new Error('must not link'); } };
  assert.equal(showStartupFailure(plain, new Error('Could not start')), RELOAD);
  assert.equal(plain.textContent, RELOAD);
});

// Mid-session context loss in the page: MapLibre fires webglcontextlost (and
// webglcontextrestored when it brings the context back). The advice shows
// while the context is gone and hides when it returns.
test('a lost context shows the reload advice until the context is restored', () => {
  const handlers = {};
  const map = { on: (kind, fn) => { handlers[kind] = fn; } };
  const el = { hidden: true, textContent: '' };
  watchWebglContext(map, el);
  handlers.webglcontextlost();
  assert.equal(el.hidden, false);
  assert.equal(el.textContent, RELOAD);
  handlers.webglcontextrestored();
  assert.equal(el.hidden, true);
  watchWebglContext(map, null);
  watchWebglContext(null, el);
});

test('the messages say what happened and what to do, and differ from each other', () => {
  assert.match(TOO_OLD, /too old/);
  assert.match(TOO_OLD, /newer/);
  assert.match(RELOAD, /Reload the page/);
  assert.match(NO_WEBGL, /rtd-denver\.com/);
  assert.notEqual(TOO_OLD, RELOAD);
  assert.notEqual(TOO_OLD, NO_WEBGL);
  assert.notEqual(RELOAD, NO_WEBGL);
});
