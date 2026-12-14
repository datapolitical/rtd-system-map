// What to say when the map can't start. The vendor MapLibre 6.19.0 bundle uses
// class static blocks, which Safari first parsed in 16.4 (Chrome 94, Firefox 93),
// so a browser that can't parse the startup module is too old to run the map.
// The choice follows the failure itself — a parse error means too old, a WebGL
// failure means the browser could not give the map a graphics context, anything
// else is a transient failure a reload may fix — never a user-agent version (#275).
//
// No WebGL is its own failure (#548): MapLibre throws a GPUInitializationError
// ("WebGL2 is required to display this map...") when creation of its context
// fails, and reloading cannot give a browser that has no WebGL one. So that
// message says what is missing and what still works, instead of asking for a
// reload that cannot help. A context lost later, mid-session, is the opposite
// case: the browser had WebGL a moment ago, MapLibre tries to restore it, and
// a reload is the right advice while it is gone (watchWebglContext).

export const TOO_OLD = 'Your browser is too old to run this map. Update your device, or open the map on a newer one.';
export const RELOAD = 'The map couldn’t load. Reload the page to try again.';

// RTD's own site, home of its schedules: the host the build already reads RTD's
// GTFS feed from (scripts/build-data.mjs). No network fact — the link only
// points at RTD itself, for a rider whose browser cannot draw this map.
export const RTD_SITE_URL = 'https://www.rtd-denver.com/';
const NO_WEBGL_HEAD = 'This map needs WebGL (graphics acceleration), and this browser couldn’t provide it, so the map cannot draw here. Reloading will not fix that — try turning on hardware acceleration in your browser settings, updating your browser, or opening the map in another browser. RTD’s schedules are at ';
export const NO_WEBGL = `${NO_WEBGL_HEAD}rtd-denver.com.`;

// The words a failure carries, in whatever shape it arrived: an Error, a
// MapLibre event, or a browser event (which has a type but no message).
const words = (error) => `${error?.name ?? ''} ${error?.message ?? ''} ${error?.type ?? ''}`;

/** A WebGL context that was lost (`webglcontextlost`): the browser has WebGL, so a reload may fix it. */
export function isContextLost(error) {
  return /webglcontextlost|context\s*(?:was\s*)?lost|lost\s*(?:the\s*)?context/i.test(words(error));
}

/** The browser could not give the map WebGL at all — MapLibre's GPUInitializationError, or any failure naming WebGL except a context loss. */
export function isWebglFailure(error) {
  return !isContextLost(error) && /webgl|gpuinitialization/i.test(words(error));
}

/**
 * Whether a fresh canvas can have a webgl2 context (what MapLibre 6 requires),
 * releasing it at once. Asked only after a startup failure, as a second signal
 * for browsers whose failure arrives without naming WebGL. `makeCanvas` is for
 * tests; the page uses a real canvas element.
 */
export function webglSupported(makeCanvas = () => document.createElement('canvas')) {
  try {
    const gl = makeCanvas().getContext('webgl2');
    if (!gl) return false;
    gl.getExtension?.('WEBGL_lose_context')?.loseContext();
    return true;
  } catch { return false; }
}

/**
 * The message for a startup failure. `webgl` is the optional probe result
 * (webglSupported): false settles a failure that does not name WebGL — a map
 * that could not draw for want of WebGL will not be fixed by reloading either.
 */
export function startupFailure(error, webgl = null) {
  if (error instanceof SyntaxError) return TOO_OLD;
  if (isContextLost(error)) return RELOAD;
  if (webgl === false || isWebglFailure(error)) return NO_WEBGL;
  return RELOAD;
}

/**
 * Put a startup failure into `el` (the loading line). The no-WebGL message
 * carries a real link to RTD's site; its words are NO_WEBGL exactly, link text
 * and all, so the message reads the same to a screen reader.
 */
export function showStartupFailure(el, error, webgl = null) {
  const message = startupFailure(error, webgl);
  el.textContent = '';
  if (message !== NO_WEBGL) {
    el.textContent = message;
    return message;
  }
  const doc = el.ownerDocument ?? document;
  const link = doc.createElement('a');
  link.href = RTD_SITE_URL;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = 'rtd-denver.com';
  el.append(NO_WEBGL_HEAD, link, '.');
  return message;
}

/**
 * A context lost mid-session, while the map is on screen: show the reload
 * advice in `el`. MapLibre fires `webglcontextrestored` when it manages to
 * bring the context back; then the advice goes away again. (If restoration
 * itself fails, MapLibre fires an error and the advice stays.)
 */
export function watchWebglContext(map, el) {
  if (!map || !el) return;
  map.on('webglcontextlost', () => { el.textContent = RELOAD; el.hidden = false; });
  map.on('webglcontextrestored', () => { el.hidden = true; });
}
