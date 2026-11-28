// How the whole-district sheet is framed (#152, #285), as plain maths so a test can run it on the
// build's real frame at any screen size. `frame` is [west, south, east, north], what the build
// says the sheet draws (sheets.json); nothing here names a place.
const y = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);

/**
 * The zoom at which the frame fits the free part of the screen, before the page's clamps.
 * `top` and `bottom` are how much of the map the search bar and the sheet buttons cover;
 * `side` is the clear space at each side (a town's name centred on its point), `pad` the clear
 * space above the frame and below it. Returns the zoom and the vertical offset in px of the
 * frame's middle from the screen's middle, which puts it in the middle of the free band.
 */
export function wholeFit(frame, { width, height, top = 0, bottom = 0, side = 44, pad = 16 }) {
  const [w, s, e, n] = frame;
  const across = width - 2 * side;
  const down = height - top - bottom - 2 * pad;
  const zoom = Math.min(
    Math.log2(across / (512 * ((e - w) / 360))),
    Math.log2(down / (512 * (y(s) - y(n)))),
  );
  return { zoom, offset: (top - bottom) / 2 };
}

/** The frame's edges in px from the screen's top and bottom, at `zoom`, centred as wholeFit says. */
export function frameEdges(frame, { height, top = 0, bottom = 0 }, zoom) {
  const [, s, , n] = frame;
  const tall = (y(s) - y(n)) * 512 * 2 ** zoom;
  const mid = height / 2 + (top - bottom) / 2;
  return { north: mid - tall / 2, south: mid + tall / 2 };
}
