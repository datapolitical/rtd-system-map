// Prototype guard: the rider-journey harness must not grade a map whose
// transit layers never drew (blank bands = `npm run build:data` missing),
// because drivers then report wrong/incomplete answers for a build fault.
// Pure and exportable so test/journeys-harness.test.mjs can pin it.

export const TRANSIT_LAYER_PREFIXES = ['route-', 'rail-', 'bus-', 'transit-', 'sheet-', 'line-', 'stop-'];

// Layer ids from the live style that carry transit (not ground/roads/labels).
export function transitLayerIds(layerIds = []) {
  return layerIds.filter((id) => TRANSIT_LAYER_PREFIXES.some((pre) => String(id).startsWith(pre)));
}

// Rendered transit features seen in step 1; 0 means nothing transit drew.
export function assertTransitDrawn(renderedTransitFeatures) {
  const n = Number(renderedTransitFeatures) || 0;
  if (n <= 0) {
    throw new Error(
      'prototype guard: no transit layer drawn in step 1 (0 rendered transit features) — ' +
      'blank map bands usually mean the built data is missing; run `npm run build:data` ' +
      'and retry instead of grading this run'
    );
  }
  return n;
}
