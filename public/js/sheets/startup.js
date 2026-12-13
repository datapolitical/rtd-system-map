// What to say when the map can't start. The vendor MapLibre 6.19.0 bundle uses
// class static blocks, which Safari first parsed in 16.4 (Chrome 94, Firefox 93),
// so a browser that can't parse the startup module is too old to run the map.
// The choice follows the failure itself — a parse error means too old, anything
// else is a transient failure a reload may fix — never a user-agent version (#275).

export const TOO_OLD = 'Your browser is too old to run this map. Update your device, or open the map on a newer one.';
export const RELOAD = 'The map couldn’t load. Reload the page to try again.';

export function startupFailure(error) {
  return error instanceof SyntaxError ? TOO_OLD : RELOAD;
}
