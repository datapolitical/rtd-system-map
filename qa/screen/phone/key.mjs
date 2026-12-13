// key-mismatch: the page's key against what is drawn (survey fault 40; ESRI-MEG, C04).
//
// What the page has (read from public/index.html and public/js/sheets/main.js, said again in notes/phone-run.md): no key for line colours,
// line styles or marks. It has one key: RTD's stop-group table (`#key`), shown only where lettered bus stops are in view, a square per
// stop letter with the routes that use it. It also has a "List what's in view" button, which lists the rail lines and bus routes the
// rendered features hold; the list is made from the same query as the drawing, so it cannot differ from it and is not compared here.
//
// So the comparison is the stop-group key against the lettered stops and the bus routes drawn in the same view:
//   letter-unkeyed   a stop letter is drawn and the key has no square for it
//   letter-undrawn   the key has a square for a letter no stop in view carries
//   route-undrawn    the key lists a route that is not drawn on the screen
import { make } from '../detect/common.mjs';

/** key: {title, rows: [{letter, routes: []}]}; drawn: {letters: [], routes: []} (both read from the page, per view). */
export function compareKey(key, drawn) {
  const keyed = new Set(key.rows.map((r) => String(r.letter))), letters = new Set((drawn.letters ?? []).map(String)), routes = new Set((drawn.routes ?? []).map(String));
  const out = [];
  for (const l of letters) if (!keyed.has(l)) out.push({ level: 'letter-unkeyed', what: l });
  for (const r of key.rows) {
    if (!letters.has(String(r.letter))) out.push({ level: 'letter-undrawn', what: String(r.letter) });
    for (const x of r.routes) if (!routes.has(String(x))) out.push({ level: 'route-undrawn', what: `${r.letter}:${x}` });
  }
  return out;
}

export function keyMismatch(records, config) {
  const out = [];
  for (const rec of records) {
    const k = rec.phone?.key;
    if (!k || !k.shown) continue;
    for (const d of compareKey(k.key, k.drawn)) {
      const text = d.level === 'letter-unkeyed' ? `A stop lettered ${d.what} is drawn but the key "${k.key.title}" has no entry for ${d.what}.`
        : d.level === 'letter-undrawn' ? `The key "${k.key.title}" has an entry for stop ${d.what} but no stop with that letter is drawn in this view.`
          : `The key "${k.key.title}" lists route ${d.what.split(':')[1]} at stop ${d.what.split(':')[0]} but no line for it is drawn in this view.`;
      out.push(make(rec, config, { kind: 'key-mismatch', rule: 'ESRI-MEG, C04', level: d.level, target: `${k.key.title}:${d.what}`, severity: 'note', text, measure: { letters: k.drawn.letters.length, routes: k.drawn.routes.length } }));
    }
  }
  return out;
}
