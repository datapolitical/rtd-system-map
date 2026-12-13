// Which corner the stop-group key stands in (#431): free of the group's stops first
// (main.js keeps that rule), then covering the least of what a rider came to see. A
// place or station name, or a Live alert mark, under the key is a fact hidden
// (Principles 1 and 2, and the key's own "never over a name" rule for Live marks), so
// those count before the network lines a corner would cover: a corner covering none of
// them beats any corner covering some, if every clear corner covers one the least
// covering is taken. Only the key moves; names, marks and vehicles never do.

/** Layers whose words the key must not cover: place names, station names, a bus hall's
 * name and landmark names, each drawing's own copy. Street and route lettering is not
 * a place name and does not steer the key (#431 scope). */
export const isKeyNameLayer = (l) => l.type === 'symbol' && l.layout?.visibility !== 'none'
  && (/^place-/.test(l.id) || /^name-/.test(l.id) || /^hall-label-/.test(l.id) || /^landmark-\d+$/.test(l.id));

/** Live's alert marks as drawn: a closed stop's X, an elevator badge and a route's
 * warning badge, including the badge's per-drawing copies. Vehicle markers are not
 * alert marks and never steer the key; they are never moved either. */
export const isKeyAlertLayer = (l) => l.type === 'symbol' && l.layout?.visibility !== 'none'
  && l.id.startsWith('live-alert-');

export const keyNameLayerIds = (layers) => (layers ?? []).filter(isKeyNameLayer).map((l) => l.id);
export const keyAlertLayerIds = (layers) => (layers ?? []).filter(isKeyAlertLayer).map((l) => l.id);

/** Distinct features in a query result: the same drawn name or mark can come back once
 * per tile it touches, and it is still one name the key would hide. */
export function distinctCount(features) {
  const seen = new Set();
  for (const f of features ?? []) {
    const p = f.properties ?? {};
    seen.add([f.layer?.id ?? '', p.nid ?? p.id ?? '', p.name ?? p.text ?? p.label ?? '', p.kind ?? '', JSON.stringify(f.geometry?.coordinates ?? '')].join('|'));
  }
  return seen.size;
}

/** One corner's score: names and alert marks first, then the network it would cover. */
export function slotScore({ network = 0, names = 0, marks = 0 } = {}) {
  return { protected: names + marks, network };
}
export const compareSlotScores = (a, b) => (a.protected - b.protected) || (a.network - b.network);

/** The least-covering of `slots` by `scoreOf` (raw counts per corner): protected
 * coverage first, then network; a tie keeps the earliest slot, as the old count did. */
export function chooseSlot(slots, scoreOf) {
  let best = null, bestScore = null;
  for (const slot of slots ?? []) {
    const score = slotScore(scoreOf(slot));
    if (!best || compareSlotScores(score, bestScore) < 0) { best = slot; bestScore = score; }
  }
  return best;
}

/** Whether a corner covers any name or alert mark worth keeping clear of. */
export const coversProtected = ({ names = 0, marks = 0 } = {}) => names + marks > 0;
