// target-small: every thing a rider can tap, its box, and how far it is from the nearest other one.
//
// Rule (WCAG 2.2 SC 2.5.8, Target Size (Minimum); Apple's Human Interface Guidelines, default control size 44 pt):
// a target is at least 24 by 24 css px, or it is smaller and a circle of 24 px diameter centred on its box meets no other
// target (and no other undersized target's circle). Inline targets (a link inside a sentence) are exempt. Below 44 is a note.
// A target under 24 px without the exception is a fault by the standard: this kind is the one phone kind that starts as one.
//
// Two sources of targets. The page's controls come from the page itself (`readTargets`, run in the page): every element
// that is a button, link, field or has a click handler, visible and not covered. The map's own features come from the
// page's tap rule (public/js/sheets/main.js: a tap picks the nearest feature within `reach` css px of the finger), so a
// mark's tappable box is its drawn box grown by `reach` on every side.
import { boxGap, centre, pointBoxGap, r1 } from './lib.mjs';
import { make } from '../detect/common.mjs';

/**
 * Runs in the page. `handlers`: selectors' worth of elements the driver found with click listeners (marked data-scr-handler).
 * Returns [{sel, name, tag, box, kind: 'control', inline, covered, hiddenUntilFocus, handler}].
 */
export function readTargets() {
  const W = innerWidth, H = innerHeight;
  const sel = (el) => el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/)[0] : ''}`;
  const nameOf = (el) => (el.getAttribute('aria-label') || el.innerText || el.placeholder || el.title || el.getAttribute('href') || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const roles = new Set(['button', 'link', 'option', 'tab', 'combobox', 'switch', 'checkbox', 'menuitem', 'radio', 'slider', 'textbox', 'searchbox']);
  const cand = [...document.body.querySelectorAll('*')].filter((el) => {
    if (el.closest('.maplibregl-canvas-container') && el.tagName !== 'BUTTON') return false;
    const t = el.tagName;
    if (['BUTTON', 'SELECT', 'TEXTAREA', 'SUMMARY'].includes(t)) return true;
    if (t === 'A' && el.hasAttribute('href')) return true;
    if (t === 'INPUT' && el.type !== 'hidden') return true;
    if (roles.has(el.getAttribute('role'))) return true;
    if (el.hasAttribute('tabindex') && el.tabIndex >= 0) return true;
    return el.hasAttribute('data-scr-handler') || el.hasAttribute('onclick');
  });
  const out = [];
  for (const el of cand) {
    const r = el.getBoundingClientRect();
    let hidden = false, o = 1, pe = true;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden') { hidden = true; break; }
      o *= +s.opacity;
      if (e === el && s.pointerEvents === 'none') pe = false;
    }
    if (hidden || o < 0.05 || !pe || r.width < 0.5 || r.height < 0.5) continue;
    if (r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) continue;
    if (el.disabled) continue;
    const cx = Math.min(W - 1, Math.max(0, r.left + r.width / 2)), cy = Math.min(H - 1, Math.max(0, r.top + r.height / 2));
    const top = document.elementFromPoint(cx, cy);
    const covered = !!top && top !== el && !el.contains(top) && !top.contains(el);
    // Visually hidden until focused (the "list what's in view" button): not on the screen for a finger.
    const hiddenUntilFocus = r.width <= 2 && r.height <= 2;
    const cs = getComputedStyle(el);
    let inline = false;
    if (el.tagName === 'A' && cs.display === 'inline') {
      const p = el.parentElement, own = el.textContent.trim().length;
      inline = !!p && p.textContent.trim().length > own + 3;
    }
    out.push({ sel: sel(el), name: nameOf(el), tag: el.tagName.toLowerCase(), kind: 'control', box: [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 100) / 100), inline, covered, hiddenUntilFocus, handler: el.hasAttribute('data-scr-handler') });
  }
  // Keep the innermost: a wrapper that holds a smaller target is not a target of its own.
  const inside = (u, t) => u.box[0] >= t.box[0] - 0.01 && u.box[1] >= t.box[1] - 0.01 && u.box[0] + u.box[2] <= t.box[0] + t.box[2] + 0.01 && u.box[1] + u.box[3] <= t.box[1] + t.box[3] + 0.01 && (u.box[2] < t.box[2] - 0.01 || u.box[3] < t.box[3] - 0.01);
  return out.filter((t) => !out.some((u) => u !== t && inside(u, t)));
}

/** Classes of marks and labels in a record that the page's tap rule answers (the click handler's own list: station, letter, stop, bus number). */
export const TAP_MARKS = (m) => m.cls === 'station' || m.cls === 'letter-chip' || /stop/.test(m.cls ?? '');
export const TAP_LABELS = (l) => l.cls === 'bus-number' || l.cls === 'bus-stack';

/** The map's tappable features of a record: each mark's and label's drawn box grown by the page's tap reach. */
export function mapTargets(rec, reach) {
  if (!(reach > 0)) return [];
  const grow = (b) => [b[0] - reach, b[1] - reach, b[2] + 2 * reach, b[3] + 2 * reach];
  // A mark cut by the screen's edge shows only part of itself: its box says nothing about its size.
  const clipped = (b) => b[0] < 1 || b[1] < 1 || b[0] + b[2] > rec.size.w - 1 || b[1] + b[3] > rec.size.h - 1;
  const out = [];
  for (const m of rec.marks ?? []) if (TAP_MARKS(m) && m.ink > 0.1 && !clipped(m.box)) out.push({ sel: `map:${m.cls}`, name: m.id != null ? `${m.cls} ${m.id}` : m.cls, kind: 'map', drawn: m.box, box: grow(m.box), key: m.key });
  for (const l of rec.labels ?? []) if (TAP_LABELS(l) && l.box && !clipped(l.box)) out.push({ sel: `map:${l.cls}`, name: String(l.text ?? l.cls), kind: 'map', drawn: l.box, box: grow(l.box), key: l.key });
  return out;
}

/**
 * The table: for each target its size, its nearest other target, and the standard's verdict.
 * verdict: 'ok' (24 and over), 'spacing' (under 24, saved by the spacing exception), 'inline' (exempt), 'fault' (under 24, no exception).
 * `apple`: whether it reaches 44. Targets that are covered or hidden until focus are listed but not judged.
 */
export function judgeTargets(targets, cfg = { min: 24, apple: 44, circle: 24 }) {
  const live = targets.filter((t) => !t.covered && !t.hiddenUntilFocus);
  const R = cfg.circle / 2;
  const small = (t) => t.box[2] < cfg.min - 1e-6 || t.box[3] < cfg.min - 1e-6;
  return targets.map((t) => {
    const row = { sel: t.sel, name: t.name, kind: t.kind, box: t.box, w: r1(t.box[2]), h: r1(t.box[3]), inline: !!t.inline };
    if (t.covered || t.hiddenUntilFocus) return { ...row, verdict: t.covered ? 'covered' : 'hidden', apple: null, nearest: null };
    let nearest = null;
    for (const u of live) {
      if (u === t) continue;
      const d = boxGap(t.box, u.box);
      if (!nearest || d < nearest.distance) nearest = { distance: r1(d), sel: u.sel, name: u.name };
    }
    const apple = t.box[2] >= cfg.apple && t.box[3] >= cfg.apple;
    let verdict = 'ok';
    if (small(t)) {
      const [cx, cy] = centre(t.box);
      const clash = live.some((u) => {
        if (u === t) return false;
        if (small(u)) { const [ux, uy] = centre(u.box); return Math.hypot(cx - ux, cy - uy) < cfg.circle - 1e-6; }
        return pointBoxGap(cx, cy, u.box) < R - 1e-6;
      });
      verdict = t.inline ? 'inline' : clash ? 'fault' : 'spacing';
    }
    return { ...row, verdict, apple, nearest };
  });
}

/** target-small: a fault for an undersized target without the exception (controls and the map's features); a note under 44 by 44. */
export function targetSmall(records, config) {
  const cfg = config.phone?.target ?? { min: 24, apple: 44, circle: 24 };
  const out = [];
  for (const rec of records) {
    const list = rec.phone?.targets;
    if (!list) continue;
    // Controls are the same in every view of a theme; the map's features differ. Findings merge by target.
    for (const row of judgeTargets(list, cfg)) {
      if (row.verdict === 'fault') out.push(make(rec, config, { kind: 'target-small', rule: 'WCAG 2.5.8', level: row.kind, target: `${row.kind}:${row.sel}${row.kind === 'control' ? '' : ''}:${row.name}`.slice(0, 90), severity: 'fault', box: row.box,
        text: `${row.name || row.sel} is ${row.w} by ${row.h} css px, under ${cfg.min} by ${cfg.min}, and another target is within ${cfg.circle / 2} px of its centre (nearest ${row.nearest?.distance ?? '?'} px away: ${row.nearest?.name ?? row.nearest?.sel ?? 'none'}).`,
        measure: { w: row.w, h: row.h, nearest: row.nearest?.distance ?? null }, threshold: { min: cfg.min } }));
      else if ((row.verdict === 'ok' || row.verdict === 'spacing') && row.apple === false && row.kind === 'control') out.push(make(rec, config, { kind: 'target-small', rule: 'Apple HIG 44 pt', level: 'under-44', target: `control:${row.sel}:${row.name}`.slice(0, 90), severity: 'note', box: row.box,
        text: `${row.name || row.sel} is ${row.w} by ${row.h} css px: ${row.verdict === 'ok' ? 'meets the standard\'s 24 px' : 'under 24 but saved by the spacing exception'}, under Apple's 44 by 44 default.`,
        measure: { w: row.w, h: row.h, nearest: row.nearest?.distance ?? null }, threshold: { apple: cfg.apple } }));
    }
  }
  return out;
}
