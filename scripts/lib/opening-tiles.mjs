// The tile paths the opening view's early warm-up covers (public/index.html's head
// script and the data-ranges stamp scripts/poster.mjs computes from this view).
// drawing-handoff.js stages the opening drawing's tile managers at
// floor(drawing.zoom), not at the fractional opening zoom a quarter step inside the
// band; covering the fractional view misses the column the staged map asks for
// (#968). Compute the tile coverage at the staged zoom.
export function openingTilePaths({ view, early, sizes }) {
  const [z, lat, lon] = view.split('/').map(Number);
  const stage = Math.floor(z);
  const paths = new Set();
  for (const { width, height } of sizes) for (const [name, tz] of Object.entries(early)) {
    const n = 2 ** tz, size = (512 * 2 ** stage) / n;
    const cx = ((lon + 180) / 360) * n;
    const cy = ((1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2) * n;
    for (let x = Math.floor(cx - width / 2 / size); x <= Math.floor(cx + width / 2 / size); x++)
      for (let y = Math.floor(cy - height / 2 / size); y <= Math.floor(cy + height / 2 / size); y++)
        paths.add(`/tiles/${name}/${tz}/${x}/${y}.pbf`);
  }
  return paths;
}
