// The Key (#492): what every mark on the map means, in plain words, with a
// swatch of the mark itself. Every swatch size and colour comes from the same
// constants the map draws with (style.js, imported here; frequency.js for the
// street classes), so a swatch cannot drift from the map: change the drawing
// and the key changes with it. Rows follow the drawing on screen, exactly as
// the layers do (style.js, layersFor): part-time dashes at every drawing,
// route numbers and lettered-stop squares from sheet 2, stop rings only on
// sheet 4. A row appears only when the data has that thing (a train colour, a
// lettered-stop group). Nothing about RTD's network is named here: colours
// and letters come from the data the page already loaded.
import {
  RAIL, GAP, sample, BUS_WIDTH, BUS_STEP, BUS_SPINE, busInk, busWash,
  expressInk, expressWash, airportInk, airportWash, railInk,
  PALETTES, GROUP, GROUP_INK, STOP_RING, NUMBER_SIZE, DASH,
  MARKED_DASH, DASH_CASING, PART_TIME_DASH, LIMITED_DASH, WIDTH_FLOOR, HALL_EDGE,
  LETTER_DISC, LETTER_CHIP, LETTER_TEXT, BADGE_RIM, BADGE_CASING_RIM,
  STATION_DOT_OVER, STATION_TICK, STATION_FAT, STATION_FAT_OVER,
  EXPRESS_SHIELD, AIRPORT_PLANE, PLANE_PATH,
} from './style.js';
import { STREET_CLASSES } from '../frequency.js';

const classLabel = (id) => STREET_CLASSES.find((c) => c.id === id)?.label ?? id;
// One sheet's bus width for a class, interpolated between sheets as the map does.
const busWidth = (drawingId, cls) => sample(
  Object.fromEntries(Object.entries(BUS_WIDTH).map(([n, per]) => [n, per[cls]])), drawingId);

/**
 * The key's sections for one drawing and theme. `colors` are the rail colours
 * from the data (sheets.json), `rail` the lines (`meta.rail`: route letter and
 * colour), `groupLetters` the first stop group's letters, all from the data.
 */
export function keySections({ theme = 'dark', drawingId = 3, colors = [], rail = [], groupLetters = [], extras = [], time = 'weekday' } = {}) {
  const c = PALETTES[theme];
  const overview = drawingId < 2;
  const ink = busInk(theme, drawingId, colors);
  const wash = busWash(theme, colors);
  const railFirst = rail[0];
  const railColor = railFirst?.color ?? colors[0];
  const railLine = railColor ? railInk(theme, railColor) : null;
  const w = sample(RAIL, drawingId);

  // Frequency: the six street classes drawn as the steps style.js draws them
  // (BUS_STEP), the busiest two a size up (BUS_WIDTH). Each row's classes are
  // exactly the classes its swatch draws.
  const freqRow = (id, classes, label, sub) => {
    const rep = classes[0];
    const width = busWidth(drawingId, rep);
    const banded = BUS_STEP[rep] > 0 && !overview;
    return {
      id, classes, label, sub,
      swatch: banded
        ? { kind: 'busband', width, ink: ink[rep], wash: wash[rep], spine: width * (BUS_STEP[rep] === 1 ? BUS_SPINE.mid : BUS_SPINE.top) }
        : { kind: 'line', width, color: ink[rep] },
    };
  };
  const sections = [{
    id: 'frequency',
    title: 'How often buses come',
    sub: 'Along a street, all routes counted together. Thicker means more often.',
    rows: [
      freqRow('freq-busiest', ['c3', 'c5'], 'Every 5 min or better', 'the busiest streets'),
      freqRow('freq-top', ['c10'], classLabel('c10')),
      freqRow('freq-mid', ['c15'], classLabel('c15')),
      freqRow('freq-quiet', ['c30', 'c60'], 'Every 16 min or more'),
    ],
  }];

  if (railLine) {
    const disc = sample(LETTER_DISC, drawingId);
    // One row per rail family present in the data (#507): commuter rail's letter sits in a
    // rounded square, light rail's in a circle. Falls back to the first line when the data
    // carries no kind (older builds).
    const letterRows = () => {
      const mk = (r, shape, label, sub) => {
        const inked = r.color ? railInk(theme, r.color) : railLine;
        return {
          id: `rail-letter-${shape}`, label, sub,
          swatch: {
            kind: 'letterdisc', shape, radius: disc, chipRadius: sample(LETTER_CHIP, drawingId),
            color: inked.line, ink: inked.ink, letter: r.route,
            textSize: disc * LETTER_TEXT, ground: c.ground,
            // The rim the map draws: the line casing where the light theme cases it
            // (style.js badgeCasing/badgeRimWidth), the ground otherwise.
            rim: inked.casing ?? c.ground, rimWidth: inked.casing ? BADGE_CASING_RIM : BADGE_RIM,
          },
        };
      };
      const commuter = rail.find((r) => r.railKind === 'commuter' && r.route);
      const light = rail.find((r) => r.railKind !== 'commuter' && r.route);
      if (commuter && light) return [
        mk(light, 'disc', 'Light rail letter', 'a circle: the light rail line’s letter, on its line. Smaller circles by a station’s name are the lines that stop there'),
        mk(commuter, 'square', 'Commuter rail letter', 'a rounded square: the commuter rail line’s letter, on its line. Smaller squares by a station’s name are the lines that stop there'),
      ];
      return railFirst?.route ? [mk(railFirst, railFirst.railKind === 'commuter' ? 'square' : 'disc', 'Letter bubble', 'the train line’s letter, on its line. Smaller bubbles by a station’s name are the lines that stop there')] : [];
    };
    sections.push({
      id: 'trains', title: 'Trains', rows: [
        {
          id: 'rail-solid', label: 'Train line', sub: 'a solid line in the line’s colour',
          swatch: { kind: 'rail', width: w, rim: sample(GAP, drawingId), color: railLine.line },
        },
        ...letterRows(),
        {
          id: 'station-mark', label: 'Train station',
          sub: 'a white tick across its lines, or a dot where one line stops',
          swatch: {
            kind: 'station', railWidth: w, railColor: railLine.line,
            tick: w * STATION_TICK, hubTick: w * STATION_TICK * STATION_FAT + STATION_FAT_OVER,
            dot: w + STATION_DOT_OVER, mark: c.mark, edge: c.markEdge,
          },
        },
      ],
    });
  }

  const bandSwatch = (kind, tones, washes,extra = {}) => {
    const width = busWidth(drawingId, 'c15');
    return {
      kind, width, ink: tones.c15, line: tones.c15,
      wash: overview ? null : washes.c15,
      spine: width * BUS_SPINE.mid, ...extra,
    };
  };
  sections.push({
    id: 'buses', title: 'More bus marks', rows: [
      {
        id: 'marked-dash', label: 'Bright dashes down a bus line',
        sub: 'an express or airport bus that runs often, over its solid line — the dashes end where that bus thins out',
        swatch: {
          ...bandSwatch('dashband', ink, wash),
          dashColor: DASH[theme], dashWidth: MARKED_DASH.width(w), dasharray: MARKED_DASH.dasharray, dashCasingWidth: MARKED_DASH.width(w) * MARKED_DASH.casing, dashCasingColor: theme === 'light' ? c.ground : DASH_CASING[theme],
        },
      },
      {
        id: 'express-shield', label: 'Express bus',
        sub: 'rose line; the slanted shield along it carries its name',
        swatch: {
          ...bandSwatch('express', expressInk(theme, drawingId), expressWash(theme)),
          shieldFill: expressInk(theme, 2).c10, shield: EXPRESS_SHIELD, rim: c.ground,
        },
      },
      {
        id: 'airport-plane', label: 'Airport bus',
        sub: 'indigo line with a small plane along it',
        swatch: {
          ...bandSwatch('airport', airportInk(theme, drawingId, colors), airportWash(theme, colors)),
          planeFill: airportInk(theme, 2, colors).c10, planeDisc: c.ground, planeSize: AIRPORT_PLANE, planePath: PLANE_PATH,
        },
      },
      ...(drawingId >= 2 ? [{
        id: 'bus-numbers', label: 'Numbers beside a street',
        sub: 'the bus routes that run on that street',
        swatch: { kind: 'numbertext', text: '16, 20', size: sample(NUMBER_SIZE, drawingId), color: c.number },
      }] : []),
      {
        id: 'hall', label: 'Bus station hall',
        sub: 'a grey hall a bus station sits in',
        swatch: { kind: 'hall', fill: c.hall, edge: c.hallEdge, edgeWidth: sample(HALL_EDGE, drawingId) },
      },
    ],
  });

  const stopRows = [];
  if (drawingId >= 2 && groupLetters.length) {
    const atStop = drawingId >= 4;
    stopRows.push({
      id: 'letter-square', label: 'Lettered stop',
      sub: 'a coloured letter square on a street, where a group of stops shares a corner — the small box lists which routes use each letter',
      swatch: {
        kind: 'groupsquares',
        badge: atStop ? GROUP.stopBadge : GROUP.badge,
        rim: atStop ? GROUP.stopRim : GROUP.streetRim,
        corner: GROUP.badgeCorner, textSize: atStop ? GROUP.stopLetter : GROUP.letter,
        ground: c.ground,
        squares: groupLetters.slice(0, GROUP_INK[theme].length).map((letter, i) => ({ letter, ink: GROUP_INK[theme][i] })),
      },
    });
  }
  if (drawingId >= 4) {
    stopRows.push({
      id: 'stop-ring', label: 'Bus stop', sub: 'a ring where a bus stops',
      swatch: { kind: 'stopring', radius: STOP_RING.radius, stroke: STOP_RING.stroke, strokeColor: c.stop, fill: c.ground },
    });
  }
  if (stopRows.length) sections.push({ id: 'stops', title: 'Stops', rows: stopRows });

  {
    // Part-time streets are dashed or dotted at every drawing (style.js,
    // bus-part-time layers), so a snapped part-time excursion reads as
    // part-time on its street close in as well as far out (#82). At another
    // time (#11) there is no rush-hours dash: what runs then only a few trips
    // is dotted, and a street with no bus then is a faint hairline.
    const width = Math.max(busWidth(drawingId, 'c15'), sample(WIDTH_FLOOR, drawingId));
    const otherTime = time !== 'weekday';
    sections.push({
      id: 'part-time', title: 'Buses that run only sometimes',
      sub: otherTime
        ? 'Dashed or dotted wherever you are. A street with no bus at this time is a faint hairline.'
        : 'Dashed or dotted wherever you are.',
      rows: [
        ...(!otherTime ? [{
          id: 'part-time-peak', label: 'Rush hours only', sub: 'buses only in the rush hours',
          swatch: { kind: 'dashline', width, color: ink.c15, dasharray: PART_TIME_DASH },
        }] : []),
        {
          id: 'part-time-limited', label: otherTime ? 'A few trips at this time' : 'A few trips a day',
          swatch: { kind: 'dashline', width, color: ink.c15, dasharray: LIMITED_DASH },
        },
      ],
    });
  }
  if (extras.length) {
    sections.push({
      id: 'other-agencies', title: 'Other agencies’ buses',
      sub: 'Drawn like RTD’s buses of the same frequency, but run by another agency — not RTD.',
      rows: extras.map((e) => ({
        id: `extra-${e.route}`, label: `${e.route} — ${e.service ?? e.agency}`,
        sub: `operated by ${e.operator}`,
        swatch: freqRow(`extra-${e.route}`, ['c15'], e.route, '').swatch,
      })),
    });
  }
  return sections;
}

// --- The swatches, drawn at the sizes above (true px, as the map draws them) ---

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const px = (n) => `${Math.round(n * 100) / 100}px`;
// A dash pattern as a CSS gradient: each dasharray value is in line widths, as MapLibre reads it.
const dashBackground = (color, width, dasharray) => {
  const on = Math.max(1, dasharray[0] * width);
  const off = Math.max(1, dasharray[1] * width);
  return `repeating-linear-gradient(90deg, ${color} 0 ${px(on)}, transparent ${px(on)} ${px(on + off)})`;
};
const lineBox = (inner, h = 30) => `<span style="position:relative;display:flex;align-items:center;justify-content:center;width:72px;height:${h}px">${inner}</span>`;
const hLine = (width, height, background, extra = '') =>
  `<span style="display:block;width:${px(width)};height:${px(height)};border-radius:${px(height / 2)};background:${background};${extra}"></span>`;

function swatchHtml(s) {
  switch (s.kind) {
    case 'line':
      return lineBox(hLine(66, s.width, s.color));
    case 'dashline':
      return lineBox(hLine(66, s.width, dashBackground(s.color, s.width, s.dasharray), 'border-radius:0'));
    case 'busband':
      return lineBox(`<span style="position:relative;display:flex;align-items:center;justify-content:center;width:66px;height:${px(s.width)};border-radius:${px(s.width / 2)};background:${s.wash}">${hLine(66, s.spine, s.ink)}</span>`);
    case 'dashband':
      return lineBox(`<span style="position:relative;display:flex;align-items:center;justify-content:center;width:66px;height:${px(s.width)};border-radius:${px(s.width / 2)};background:${s.wash ?? 'transparent'}">`
        + `${s.wash ? hLine(66, s.spine, s.ink) : hLine(66, s.width, s.ink)}`
        + (s.dashCasingWidth ? `<span style="position:absolute;display:block;width:66px;height:${px(s.dashCasingWidth)};background:${dashBackground(s.dashCasingColor, s.dashCasingWidth, s.dasharray)}"></span>` : '')
        + `<span style="position:absolute;display:block;width:66px;height:${px(s.dashWidth)};background:${dashBackground(s.dashColor, s.dashWidth, s.dasharray)}"></span></span>`);
    case 'rail':
      return lineBox(`<span style="position:relative;display:flex;align-items:center;justify-content:center;width:66px;height:${px(s.width + 2 * s.rim)};border-radius:${px((s.width + 2 * s.rim) / 2)}">${hLine(66, s.width, s.color)}</span>`);
    case 'letterdisc': {
      const disc = (r, size) => `<span style="flex:none;display:grid;place-items:center;width:${px(2 * r + 2 * s.rimWidth)};height:${px(2 * r + 2 * s.rimWidth)};border-radius:${s.shape === 'square' ? '30%' : '50%'};background:${s.rim};box-sizing:border-box"><span style="display:grid;place-items:center;width:${px(2 * r)};height:${px(2 * r)};border-radius:${s.shape === 'square' ? '30%' : '50%'};background:${s.color};color:${s.ink};font-size:${px(size)};font-weight:800;line-height:1">${esc(s.letter)}</span></span>`;
      return `<span style="display:flex;align-items:center;gap:8px;width:72px;justify-content:center">${disc(s.radius, s.textSize)}${disc(s.chipRadius, s.chipRadius * LETTER_TEXT)}</span>`;
    }
    case 'station': {
      const bar = (inner) => `<span style="position:relative;display:flex;align-items:center;justify-content:center;width:34px;height:30px">${hLine(34, s.railWidth, s.railColor)}${inner}</span>`;
      const tick = `<span style="position:absolute;display:block;width:${px(s.tick)};height:24px;border-radius:${px(s.tick / 2)};background:${s.mark};box-shadow:0 0 0 1.3px ${s.edge}"></span>`;
      const dot = `<span style="position:absolute;display:block;width:${px(s.dot)};height:${px(s.dot)};border-radius:50%;background:${s.mark};box-shadow:0 0 0 1.3px ${s.edge};box-sizing:border-box"></span>`;
      return `<span style="display:flex;gap:4px">${bar(tick)}${bar(dot)}</span>`;
    }
    case 'express': {
      const shield = `<span style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:${s.shield.w}px;height:${s.shield.h}px;background:${s.rim};clip-path:polygon(17% 0,100% 0,83% 100%,0 100%)"><span style="display:block;margin:1.4px;width:${s.shield.w - 2.8}px;height:${s.shield.h - 2.8}px;background:${s.shieldFill};clip-path:polygon(20% 0,100% 0,80% 100%,0 100%)"></span></span>`;
      const body = s.wash
        ? `<span style="position:relative;display:flex;align-items:center;justify-content:center;width:66px;height:${px(s.width)};border-radius:${px(s.width / 2)};background:${s.wash}">${hLine(66, s.spine, s.ink)}</span>`
        : hLine(66, s.width, s.line);
      return lineBox(`<span style="position:relative;display:flex;align-items:center">${body}${shield}</span>`);
    }
    case 'airport': {
      const plane = `<span style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:grid;place-items:center;width:${s.planeSize}px;height:${s.planeSize}px;border-radius:50%;background:${s.planeDisc}"><svg width="${s.planeSize - 2}" height="${s.planeSize - 2}" viewBox="-6.5 -6.5 13 13" aria-hidden="true"><path d="${s.planePath}" fill="${s.planeFill}"/></svg></span>`;
      const body = s.wash
        ? `<span style="position:relative;display:flex;align-items:center;justify-content:center;width:66px;height:${px(s.width)};border-radius:${px(s.width / 2)};background:${s.wash}">${hLine(66, s.spine, s.ink)}</span>`
        : hLine(66, s.width, s.line);
      return lineBox(`<span style="position:relative;display:flex;align-items:center">${body}${plane}</span>`);
    }
    case 'numbertext':
      return `<span style="display:grid;place-items:center;width:72px;height:30px;color:${s.color};font-size:${px(s.size)};font-weight:600;line-height:1">${esc(s.text)}</span>`;
    case 'hall':
      return `<span style="display:block;width:58px;height:18px;border-radius:2px;background:${s.fill};border:${px(Math.max(s.edgeWidth, 0.5))} solid ${s.edge};box-sizing:border-box"></span>`;
    case 'groupsquares': {
      const square = (q) => `<span style="display:grid;place-items:center;width:${px(s.badge + 2 * s.rim)};height:${px(s.badge + 2 * s.rim)};border-radius:${px(s.corner + s.rim)};background:${s.ground}"><span style="display:grid;place-items:center;width:${px(s.badge)};height:${px(s.badge)};border-radius:${px(s.corner)};background:${q.ink};color:${s.ground};font-size:${px(s.textSize)};font-weight:700;line-height:1">${esc(q.letter)}</span></span>`;
      return `<span style="display:flex;gap:4px;align-items:center">${s.squares.map(square).join('')}</span>`;
    }
    case 'stopring':
      return `<span style="display:block;width:${px(2 * s.radius + s.stroke)};height:${px(2 * s.radius + s.stroke)};border-radius:50%;background:${s.fill};border:${px(s.stroke)} solid ${s.strokeColor};box-sizing:border-box"></span>`;
    default:
      return '';
  }
}

/** The panel's sections as HTML. Row words carry the meaning; swatches are pictures. */
export function keySectionsHtml(sections) {
  return sections.map((section) => `<section class="key-sec" aria-label="${esc(section.title)}">`
    + `<h3>${esc(section.title)}</h3>`
    + (section.sub ? `<p class="key-sec-sub">${esc(section.sub)}</p>` : '')
    + `<ul>${section.rows.map((row) => `<li class="key-row"><span class="key-swatch" aria-hidden="true">${swatchHtml(row.swatch)}</span>`
      + `<span class="key-text"><b>${esc(row.label)}</b>${row.sub ? `<span>${esc(row.sub)}</span>` : ''}</span></li>`).join('')}</ul></section>`).join('');
}
