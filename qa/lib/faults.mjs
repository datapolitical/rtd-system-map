// One switch for every scripted check that opens the live or preview site
// (#1183): a test browser must never page Chris with the map's own fault
// reports. The page reads the flag before it installs its reporters
// (public/js/sheets/faults.js), so set it in an init script - before any page
// code runs - rather than in the address, which checks also use to select what
// they measure. Checks of fault reporting itself keep it on, against a stub.

export const OFF_FLAG = '__rtdFaultsOff';

// The function is serialised into the page, so it must not close over this
// module's names: the flag is passed in.
export const off = (flag) => { window[flag] = true; };

/** Turn the page's fault reporting off for every navigation of a page or context. */
export async function quietFaults(pageOrContext) {
  await pageOrContext.addInitScript(off, OFF_FLAG);
  return pageOrContext;
}
