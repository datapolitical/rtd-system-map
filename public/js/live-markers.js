// Bus marker candidates for the live comparison (?marker=12 or ?marker=15). Temporary: the
// one Chris picks becomes the default and this switch goes. With no switch, nothing here runs.
//
// How the route number stays upright while the marker turns: the marker is an icon turned by the
// relay's heading (`icon-rotate`, map-aligned), and its number is the SAME symbol's text, which
// is viewport-aligned and so never turns. Both are anchored on the marker's centre, so the
// number stays in the middle of the body at every angle. The body is drawn about its own centre,
// with the heading tip reaching past it, so turning it never moves the number off the body.
import { NUMBERS_FROM } from './live-state.js';

/** '12' (arrow banner), '15' (compact round) or null (today's look). */
export function markerChoice(href = globalThis.location?.href) {
  try {
    const v = new URL(href).searchParams.get('marker');
    return v === '12' || v === '15' ? v : null;
  } catch { return null; }
}

// Body sizes in CSS px. `cross` is across the heading, `along` the body along it, `tip` how far
// the heading tip reaches past the body. The number is at least ~10 px from zoom 15 up.
export const BANNER = { cross: 18, along: 20, tip: 6, rim: 3, box: 44 };
export const BANNER_WIDE = { cross: 25, along: 20, tip: 6, rim: 3, box: 48 }; // 3-4 character numbers (15L, 120X)
export const BANNER_DOT = { cross: 11, along: 9, tip: 4, rim: 2, box: 24 };
export const ROUND = { r: 8.5, reach: 1.3, rim: 2.5, box: 38 };
export const ROUND_WIDE = { r: 11.5, reach: 1.25, rim: 2.5, box: 44 };
export const ROUND_DOT = { r: 4, reach: 2.1, rim: 2, box: 20 };

/** The arrow banner: a home-plate shape pointing up (north), drawn about the body's centre. */
export function drawBanner(color, rim, { cross, along, tip, rim: rimWidth, box }, make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })) {
  const canvas = make(box * 2, box * 2);
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const c = box / 2, x0 = c - cross / 2, x1 = c + cross / 2, top = c - along / 2, bottom = c + along / 2, k = Math.min(4, cross / 3);
  ctx.beginPath();
  ctx.moveTo(x0, top);
  ctx.lineTo(c, top - tip);
  ctx.lineTo(x1, top);
  ctx.lineTo(x1, bottom - k);
  ctx.arcTo(x1, bottom, x1 - k, bottom, k);
  ctx.lineTo(x0 + k, bottom);
  ctx.arcTo(x0, bottom, x0, bottom - k, k);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = rim; ctx.lineWidth = rimWidth; ctx.stroke();
  ctx.fillStyle = color; ctx.fill();
  return ctx.getImageData(0, 0, box * 2, box * 2);
}

const SIZE = ['interpolate', ['linear'], ['zoom'], NUMBERS_FROM, 0.9, 16, 1];
const DOT_SIZE = ['interpolate', ['linear'], ['zoom'], 0, 0.6, 8, 0.7, 10, 0.82, NUMBERS_FROM, 0.95];
// Number size in px follows the marker; 3-character numbers (15L, 120X) take a smaller size to fit.
const LEN = ['length', ['to-string', ['get', 'route']]];
const LONG = ['>', LEN, 2];
// Word routes (FreeRide, MetroRide) cannot fit inside any body that stays small: no number in the marker.
const WORD = ['>', LEN, 4];
const FONT = ['interpolate', ['linear'], ['zoom'], NUMBERS_FROM, ['case', LONG, 7.5, 9], 16, ['case', LONG, 9, 10.5]];

/** Replaces today's bus dot/pin/number layers; same ids, so Live's layer placement rules apply unchanged. */
export function markerLayers(choice, palette, common, offOpacity) {
  const image = `live-bus-m${choice}`;
  return [
    { id: 'live-bus-dots', type: 'symbol', source: 'live-vehicles', maxzoom: NUMBERS_FROM,
      filter: ['==', ['get', 'mode'], 'bus'], layout: { ...common, 'icon-image': `${image}-dot`, 'icon-size': DOT_SIZE },
      paint: { 'icon-opacity': offOpacity } },
    { id: 'live-buses', type: 'symbol', source: 'live-vehicles', minzoom: NUMBERS_FROM,
      filter: ['==', ['get', 'mode'], 'bus'], layout: { ...common, 'icon-image': ['case', LONG, `${image}-wide`, image], 'icon-size': SIZE,
        'text-field': ['case', WORD, '', ['get', 'route']], 'text-font': ['Overpass ExtraBold'], 'text-optional': false,
        'text-size': FONT,
        'text-allow-overlap': true, 'text-ignore-placement': true, 'text-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport' },
      paint: { 'icon-opacity': offOpacity, 'text-opacity': offOpacity, 'text-color': palette.ground } },
  ];
}
