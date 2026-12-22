// How the whole-district sheet is framed (#152, #285), as plain maths so a test can run it on the
// build's real frame at any screen size. `frame` is [west, south, east, north], what the build
// says the sheet draws (sheets.json); nothing here names a place.
const y = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);

// The clearances, in one place so the page, qa/wholecheck.mjs and the wide-zoom report agree (#211).
export const WHOLE_SIDE = 44;
export const WHOLE_PAD = 16;

/**
 * The room the whole district has, from the rectangles the page lays out (getBoundingClientRect
 * of #map, #finder, #steps and, when it is open, #key-panel): the map's size, what the search bar
 * covers at its top, the sheet buttons at its foot, and the Key panel at its left. Safe-area
 * insets are inside those rectangles.
 */
export function roomFrom(box, finder, steps, panel) {
  // An open Key panel is an opaque sheet over the map's left: the frame starts to its right
  // (with the same clear space a name gets), not behind it. Closed, it costs nothing.
  const left = panel ? Math.max(WHOLE_SIDE, panel.right - box.left + WHOLE_PAD) : WHOLE_SIDE;
  return {
    width: box.width,
    height: box.height,
    top: finder ? Math.max(0, finder.bottom - box.top) : 0,
    bottom: steps ? Math.max(0, box.bottom - steps.top) : 0,
    side: WHOLE_SIDE,
    pad: WHOLE_PAD,
    left,
    right: WHOLE_SIDE,
  };
}

/**
 * The zoom at which the frame fits the free part of the screen, before the page's clamps.
 * `top` and `bottom` are how much of the map the search bar and the sheet buttons cover;
 * `side` is the clear space at each side (a town's name centred on its point), `pad` the clear
 * space above the frame and below it. Returns the zoom and the vertical offset in px of the
 * frame's middle from the screen's middle, which puts it in the middle of the free band.
 */
export function wholeFit(frame, { width, height, top = 0, bottom = 0, side = WHOLE_SIDE, pad = WHOLE_PAD, left = side, right = side }) {
  const [w, s, e, n] = frame;
  const across = width - left - right;
  const down = height - top - bottom - 2 * pad;
  const zoom = Math.min(
    Math.log2(across / (512 * ((e - w) / 360))),
    Math.log2(down / (512 * (y(s) - y(n)))),
  );
  return { zoom, offset: (top - bottom) / 2 };
}

/**
 * The opening zoom, fitted so the drawing's southern end clears the bottom controls: never
 * closer than `base` (the opening sheet's own zoom), and only ever further out when a screen is
 * too short to hold `south` above `bottom + pad` at `base`. `centreLat` is where the opening
 * camera sits (main.js, `home`). A phone is left at `base`: its southern end is meant to run off
 * the screen, and the fitting is the wider screens' (main.js gates it at the search bar's width).
 */
export function openingZoomFor({ height, bottom = 0, pad = WHOLE_PAD }, south, centreLat, base) {
  const below = y(south) - y(centreLat); // world fraction from the camera's middle to the south end
  const roomPx = height / 2 - bottom - pad; // px from the camera's middle to the bottom controls
  if (!(below > 0) || !(roomPx > 0)) return base;
  return Math.min(base, Math.log2(roomPx / (512 * below)));
}

/**
 * How far north, in degrees of latitude, the centre moves when the camera is shifted
 * `px` pixels down the screen at `zoom`: the ground one screen pixel covers at `at`
 * (Web Mercator, as the sheets are drawn). Used to keep the opening view's northern
 * line ends and letters clear of the search bar (#114 19).
 */
export function latShift(px, at, zoom) {
  return (px * 360 * Math.cos((at * Math.PI) / 180)) / (512 * 2 ** zoom);
}

/** The frame's edges in px from the screen's top and bottom, at `zoom`, centred as wholeFit says. */
export function frameEdges(frame, { height, top = 0, bottom = 0 }, zoom) {
  const [, s, , n] = frame;
  const tall = (y(s) - y(n)) * 512 * 2 ** zoom;
  const mid = height / 2 + (top - bottom) / 2;
  return { north: mid - tall / 2, south: mid + tall / 2 };
}
