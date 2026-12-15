// label-jump: the same name, at the same camera, moves against its own anchor between two neighbouring
// zooms (#159: "a name does not move more than a set distance between neighbouring zooms"). The screen
// grid samples the bottom, middle and top of each band, so a jump between those samples (or across a
// handover, 0.05 apart) is invisible to it. This pairs records that share a camera and compares the
// offset from a label's anchor to its box centre, which cancels the anchor's own projected movement.
//
// A pure function. Records are grouped by theme, viewport, screen size and camera; only consecutive
// zooms at most `gapMax` apart are compared, so a whole band or an unrelated camera never pairs.
import { make, targetOf } from './common.mjs';

const r6 = (v) => Math.round(v * 1e6) / 1e6;

/** A label's identity across records: its station id for a name, else its class and text. */
const identity = (l) => (l.cls === 'name' ? `name|${l.id ?? l.text}` : `${l.cls}|${l.text}`);

const centre = (box) => [box[0] + box[2] / 2, box[1] + box[3] / 2];

export function labelJump(records, config) {
  const c = config.jump, out = [];
  const groups = new Map();
  for (const rec of records) {
    const cam = rec.camera?.requested;
    if (!cam || !rec.size || !Array.isArray(rec.labels)) continue;
    const k = [rec.theme, rec.viewport, rec.size.w, rec.size.h, r6(cam.lat), r6(cam.lon)].join('|');
    (groups.get(k) ?? groups.set(k, []).get(k)).push(rec);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => a.camera.requested.zoom - b.camera.requested.zoom);
    for (let i = 0; i + 1 < list.length; i++) {
      const lo = list[i], hi = list[i + 1];
      const dz = hi.camera.requested.zoom - lo.camera.requested.zoom;
      if (dz <= 0 || dz > c.gapMax + 1e-9) continue;
      const at = new Map();
      for (const l of hi.labels) if (l.stable && l.anchor && l.box) at.set(identity(l), l);
      for (const a of lo.labels) {
        if (!a.stable || !a.anchor || !a.box || !c.classes.includes(a.cls)) continue;
        const b = at.get(identity(a));
        if (!b) continue;
        const [ax, ay] = centre(a.box), [bx, by] = centre(b.box);
        const moved = Math.hypot(bx - ax - (b.anchor[0] - a.anchor[0]), by - ay - (b.anchor[1] - a.anchor[1]));
        if (moved <= c.maxPx) continue;
        const side = (o) => (Math.abs(o[0]) >= Math.abs(o[1]) ? (o[0] < 0 ? 'left' : 'right') : (o[1] < 0 ? 'above' : 'below'));
        const oa = [ax - a.anchor[0], ay - a.anchor[1]], ob = [bx - b.anchor[0], by - b.anchor[1]];
        out.push(make(hi, config, {
          kind: 'label-jump', rule: 'ZM-01', level: side(oa) === side(ob) ? 'shift' : 'side', severity: 'note',
          target: targetOf(hi, b),
          text: `"${String(b.text ?? '').replace(/\s+/g, ' ')}" moves ${moved.toFixed(0)} px against its anchor between zoom ${lo.camera.requested.zoom} and ${hi.camera.requested.zoom}${side(oa) === side(ob) ? '' : `, from the ${side(oa)} of it to the ${side(ob)}`}.`,
          measure: { movedPx: +moved.toFixed(1), fromZoom: lo.camera.requested.zoom, toZoom: hi.camera.requested.zoom, fromOffset: oa.map(Math.round), toOffset: ob.map(Math.round) },
          threshold: { maxPx: c.maxPx, gapMax: c.gapMax }, box: b.box,
        }));
      }
    }
  }
  return out;
}
