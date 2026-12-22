// Shared by measure.mjs and report.mjs: the views #1140 names and how a
// style layer's id maps to the label kind a rider reads.
export const PLACES = {
  downtown: { lat: 39.7530, lon: -105.0002, what: 'downtown (Union Station)' },
  'dense-bus': { lat: 39.74055, lon: -104.98660, what: 'a dense bus area (Colfax Avenue at Broadway)' },
  suburb: { lat: 39.79899, lon: -105.08025, what: 'a suburb (Olde Town Arvada)' },
};
export const ZOOMS = [11, 13, 15, 16];

// A layer id's label kind. The first five are the issue's own list; the rest
// are the other rider-facing text the style draws, kept apart so a letter chip
// is not read as a station name.
export const KINDS = [
  ['station names', /^name-/],
  ['route numbers', /^(bus-number|bus-stack|picked-number|picked-stack)(-|$)/],
  ['street names', /^(street-name|bus-street|picked-street)(-|$)/],
  ['place names', /^place-/],
  ['vehicle labels', /^live/],
  ['letter chips', /^letter-chip-/],
  ['line letters', /^letter-/],
  ['station hall names', /^(hall-label|hall-label-var|hall-name)(-|$)/],
  ['water names', /^water-(name|lake|point)(-|$)/],
  ['landmark names', /^landmark-/],
  ['stop letters', /^(group-stop|stop-letter|pick-letter)(-|$)/],
  ['highway shields', /^freeway-/],
  ['express shields', /^express-shield-/],
  ['route end names', /^route-ends$/],
];
export const kindOf = (id) => KINDS.find(([, re]) => re.test(id))?.[0] ?? 'other';
