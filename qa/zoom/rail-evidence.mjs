// Classify a bounded rendered measurement without treating a noisy or clipped
// observation as a pass. Bounds and clipping must come from the measurement.
export function classifyRailEvidence({ lower, upper, minimum, clipped, occluded }) {
  if (typeof clipped !== 'boolean' || typeof occluded !== 'boolean' || !Number.isFinite(minimum) || minimum < 0) throw new Error('Expected explicit clipping, occlusion and minimum');
  if (clipped || occluded || lower == null || upper == null) return 'indeterminate';
  if (!Number.isFinite(lower) || !Number.isFinite(upper) || lower < 0 || lower > upper) throw new Error('Invalid rendered gap bounds');
  if (upper < minimum) return 'below-minimum';
  if (lower >= minimum) return 'at-or-above-minimum';
  return 'indeterminate';
}

// A horizontal raster cross-section of a locally straight gap. `background`
// is the number of fully background-colored device pixels; `edgePixels` bounds
// the unresolved antialiased edge at EACH side. slope is dx/dy, bounded from
// neighboring rows. This bounds the local perpendicular gap, not a whole pack.
export function rasterGapBounds({ background, edgePixels, dpr, slopeMin, slopeMax }) {
  if (![background, edgePixels, dpr, slopeMin, slopeMax].every(Number.isFinite) || background < 0 || edgePixels < 0 || dpr <= 0 || slopeMin < 0 || slopeMax < slopeMin) throw new Error('Invalid raster measurement');
  return { lower: Math.max(0, background - 2 * edgePixels) / dpr / Math.sqrt(1 + slopeMax ** 2),
    upper: (background + 2 * edgePixels) / dpr / Math.sqrt(1 + slopeMin ** 2) };
}
