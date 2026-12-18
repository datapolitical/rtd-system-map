// Map label glyphs in Overpass, the same face as the interface (DESIGN.md,
// "Visual tokens"). MapLibre draws text from signed-distance-field glyphs in
// protobuf files, one per font and range of 256 characters; this renders them
// from the pinned font package with MapLibre's own SDF method.

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GlobalFonts, createCanvas } from '@napi-rs/canvas';
import TinySDF from '@mapbox/tiny-sdf';
import { PbfWriter } from 'pbf';

const FILES = path.resolve(import.meta.dirname, '../node_modules/@fontsource-variable/overpass/files');

// The font names map styles ask for, by weight.
export const STACKS = {
  'Overpass Regular': { weight: 400 },
  'Overpass Medium': { weight: 500 },
  'Overpass SemiBold': { weight: 600 },
  'Overpass Bold': { weight: 700 },
  'Overpass ExtraBold': { weight: 800 },
  'Overpass Italic': { weight: 400, italic: true },
};

// Latin, Latin Extended-A, and general punctuation (dashes and curly quotes).
const RANGES = [0, 256, 8192];
// Of general punctuation, only what a label can use: spaces, dashes, quotes, daggers, the bullet,
// the ellipsis, primes, the fraction slash and the euro. The rest are characters Overpass doesn't
// have, which the canvas would draw from another font; leaving them out cuts each file from
// about 10 KB sent to about 2 KB.
const PUNCTUATION = new Set([
  0x2002, 0x2003, 0x2009, 0x200a, 0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2018, 0x2019, 0x201a,
  0x201c, 0x201d, 0x201e, 0x2020, 0x2021, 0x2022, 0x2026, 0x2030, 0x2032, 0x2033, 0x2039, 0x203a,
  0x2044, 0x20ac,
]);

// MapLibre's glyph format: 24 px, with a 3 px buffer around each glyph.
const SIZE = 24;
const BUFFER = 3;
// MapLibre places a glyph's top at -17 px less its `top`, inside a line box
// centered on the anchor; this `top` centers capitals and figures in that box,
// so a route number sits in the middle of its tag.
const SHAPING_OFFSET = 17;

class NodeSDF extends TinySDF {
  _createCanvas(size) {
    return createCanvas(size, size);
  }
}

let registered = false;
function registerFonts() {
  if (registered) return;
  registered = true;
  for (const [file, family] of [
    ['overpass-latin-wght-normal.woff2', 'OverpassGlyphs'],
    ['overpass-latin-ext-wght-normal.woff2', 'OverpassGlyphs'],
    ['overpass-latin-wght-italic.woff2', 'OverpassGlyphsItalic'],
    ['overpass-latin-ext-wght-italic.woff2', 'OverpassGlyphsItalic'],
  ]) {
    GlobalFonts.registerFromPath(path.join(FILES, file), family);
  }
}

function writeGlyph(g, pbf) {
  pbf.writeVarintField(1, g.id);
  if (g.bitmap) pbf.writeBytesField(2, g.bitmap);
  pbf.writeVarintField(3, g.width);
  pbf.writeVarintField(4, g.height);
  pbf.writeSVarintField(5, g.left);
  pbf.writeSVarintField(6, g.top);
  pbf.writeVarintField(7, g.advance);
}

function writeStack(stack, pbf) {
  pbf.writeStringField(1, stack.name);
  pbf.writeStringField(2, stack.range);
  for (const g of stack.glyphs) pbf.writeMessage(3, writeGlyph, g);
}

// Every character a label can show, from the built data's strings: names, refs,
// labels, and the text the style builds from them. Over-including a string that
// is never drawn is safe; missing one would drop a letter from the map. Printable
// ASCII and the punctuation set above are always kept (the style writes some of
// them itself, such as the em space in a route list).
async function labelCharacters(dir) {
  const chars = new Set();
  for (let id = 32; id <= 126; id++) chars.add(id);
  for (const id of PUNCTUATION) chars.add(id);
  const walk = (v) => {
    if (typeof v === 'string') {
      for (const ch of v) {
        chars.add(ch.codePointAt(0));
        // The style uppercases some names (place labels), so a lowercase
        // letter in the data also needs its uppercase glyph (and back).
        for (const c of [ch.toUpperCase(), ch.toLowerCase()]) if ([...c].length === 1) chars.add(c.codePointAt(0));
      }
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  const read = async (d) => {
    for (const entry of await readdir(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) await read(full);
      else if (/\.(json|geojson)$/.test(entry.name)) {
        try { walk(JSON.parse(await readFile(full, 'utf8'))); } catch { /* not one of ours */ }
      }
    }
  };
  await read(dir);
  return chars;
}

function rangeFile(name, { weight, italic }, start, chars) {
  const sdf = new NodeSDF({
    fontSize: SIZE,
    buffer: BUFFER,
    radius: 8,
    cutoff: 0.25,
    fontFamily: italic ? 'OverpassGlyphsItalic' : 'OverpassGlyphs',
    fontWeight: String(weight),
    fontStyle: italic ? 'italic' : 'normal',
  });
  const capHeight = sdf.ctx.measureText('H').actualBoundingBoxAscent;
  const lift = capHeight / 2 - SHAPING_OFFSET;
  const glyphs = [];
  for (let id = start; id < start + 256; id++) {
    // Control characters have no glyph.
    if (id < 32 || (id >= 127 && id < 160)) continue;
    if (chars) { if (!chars.has(id)) continue; }
    else if (start === 8192 && !PUNCTUATION.has(id)) continue;
    const g = sdf.draw(String.fromCharCode(id));
    const ink = g.glyphWidth > 0 && g.glyphHeight > 0;
    glyphs.push({
      id,
      bitmap: ink ? Buffer.from(g.data) : null,
      width: ink ? g.glyphWidth : 0,
      height: ink ? g.glyphHeight : 0,
      left: g.glyphLeft,
      top: Math.round(g.glyphTop - capHeight + lift),
      advance: Math.round(g.glyphAdvance),
    });
  }
  const pbf = new PbfWriter();
  pbf.writeMessage(1, writeStack, { name, range: `${start}-${start + 255}`, glyphs });
  return pbf.finish();
}

/**
 * How wide MapLibre sets `text` in one of the map's fonts at `size` px: each glyph's advance as
 * the glyph files hold it (whole pixels at 24 px), and `spacing` ems between letters, as
 * MapLibre's text-letter-spacing adds it. The build sizes lettering it places with this.
 */
const measures = new Map();
export function textWidth(text, font, size, spacing = 0) {
  registerFonts();
  if (!measures.has(font)) {
    const { weight, italic } = STACKS[font];
    const ctx = createCanvas(8, 8).getContext('2d');
    ctx.font = `${italic ? 'italic' : 'normal'} ${weight} ${SIZE}px ${italic ? 'OverpassGlyphsItalic' : 'OverpassGlyphs'}`;
    measures.set(font, { ctx, advance: new Map() });
  }
  const m = measures.get(font);
  const chars = [...String(text)];
  let sum = 0;
  for (const ch of chars) {
    if (!m.advance.has(ch)) m.advance.set(ch, Math.round(m.ctx.measureText(ch).width));
    sum += m.advance.get(ch);
  }
  return ((sum + spacing * SIZE * Math.max(0, chars.length - 1)) * size) / SIZE;
}

export async function buildGlyphs(out, { dataDir } = {}) {
  registerFonts();
  let chars;
  if (dataDir) {
    try { chars = await labelCharacters(dataDir); } catch { chars = undefined; }
  }
  let files = 0;
  for (const [name, style] of Object.entries(STACKS)) {
    const dir = path.join(out, name);
    await mkdir(dir, { recursive: true });
    for (const start of RANGES) {
      await writeFile(path.join(dir, `${start}-${start + 255}.pbf`), rangeFile(name, style, start, chars));
      files++;
    }
  }
  return files;
}
