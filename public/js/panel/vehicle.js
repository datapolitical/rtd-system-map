// A vehicle's panel words (#13, DESIGN.md "Tap anything": "A vehicle (in Live): its route,
// where it's headed, how late it is, and how full"). Pure: it takes a vehicle from the live
// snapshot (plus its delay, worked out by the page from a matched prediction) and returns
// the lines the card shows. It knows nothing of the map that shows it, so the zoomable map
// uses it as it is (test/panel-vehicle.test.mjs).
//
// Nothing is guessed: a heading word only from a known bearing, a next stop only when the
// feed's stop resolved to a name, how full only when RTD reports occupancy, and how late
// only when a prediction matched the vehicle's own trip (Principle 1). A line with no
// honest source is left out, never filled in.

// The nearest of the four compass words for a bearing: the words stops use ("Northbound").
// The same words public/js/go.js's compass() gives Go's list.
export function compass(bearing) {
  if (!Number.isFinite(bearing)) return '';
  return ['Northbound', 'Eastbound', 'Southbound', 'Westbound'][Math.round((((bearing % 360) + 360) % 360) / 90) % 4];
}

// GTFS-realtime VehicleStopStatus occupancy (VehiclePosition.OccupancyStatus), in words a
// rider acts on. No-data (7) and not-boardable (8) say nothing about how full it is.
export const OCCUPANCY_WORDS = {
  0: 'Empty',
  1: 'Many seats available',
  2: 'Few seats available',
  3: 'Standing room only',
  4: 'Crushed standing room only',
  5: 'Full',
  6: 'Not accepting passengers',
};

/** How full a vehicle is, or '' when RTD does not say. */
export const occupancyText = (n) => OCCUPANCY_WORDS[n] ?? '';

/** How late a vehicle is, from minutes (predicted minus scheduled at its next stop), or '' when unknown. */
export function delayText(minutes) {
  if (!Number.isFinite(minutes)) return '';
  const r = Math.round(minutes);
  return r > 0 ? `${r} min late` : r < 0 ? `${-r} min early` : 'On time';
}

/**
 * The vehicle's lines for its card: where it is headed and its next stop, how late it is
 * (`delayMin`, null when no prediction matched its trip), and how full. `v` is a snapshot
 * vehicle (`{ bearing, stopName, occupancy }`).
 */
export function vehicleLines(v, { delayMin = null } = {}) {
  const lines = [];
  const way = compass(v?.bearing);
  const stop = v?.stopName ? `next stop ${v.stopName}` : '';
  if (way && stop) lines.push(`${way} · ${stop}`);
  else if (way) lines.push(way);
  else if (stop) lines.push(`Next stop ${v.stopName}`);
  const late = delayText(delayMin);
  if (late) lines.push(late);
  const full = occupancyText(v?.occupancy);
  if (full) lines.push(full);
  return lines;
}

/** What a screen reader hears when the vehicle card opens. */
export const vehicleSaid = (name, lines) => [name, ...(lines ?? [])].filter(Boolean).join('. ');
