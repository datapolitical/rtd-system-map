import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mapPath, sheetPath } from '../qa/lib/where.mjs';

// Only the sheet map is deployed. Classic is preserved on classic-archive.
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const read = (page) => fs.readFileSync(path.join(PUBLIC, page, 'index.html'), 'utf8');
// What a page asks its own site for, as written and as the path it comes to.
const refs = (page) => [...read(page).matchAll(/(?:href|src)="([^"#]+)"|url\(([^)]+)\)/g)].map((m) => m[1] ?? m[2]).filter((ref) => !/^[a-z]+:/.test(ref));
const asked = (page) => refs(page).map((ref) => new URL(ref, `http://site/${page}`).pathname);
// Without it these checks skip, loudly, instead of failing.

test('the sheet map is the only deployed application; old Classic links redirect to it', () => {
  assert.ok(asked('').includes('/js/sheets/first.js'), 'the front page runs the sheets (the first-frame bundle, #587)');
  assert.ok(!asked('').some((p) => p.startsWith('/classic')), 'and does not link to the classic map');
  assert.ok(!fs.existsSync(path.join(PUBLIC, 'classic')), 'Classic is not deployed');
  for (const name of ['main.js', 'network.js', 'select.js', 'legend.js', 'search.js']) {
    assert.ok(!fs.existsSync(path.join(PUBLIC, 'js', name)), `${name} is not deployed`);
  }
  const redirects = fs.readFileSync(path.join(PUBLIC, '_redirects'), 'utf8');
  for (const from of ['/classic', '/classic/*']) assert.ok(redirects.split('\n').includes(`${from} / 302`));
});

test('each page asks only for files the site has', () => {
  for (const page of ['']) {
    // data/ and vendor/ are made by the build and not kept in git.
    for (const p of asked(page).filter((p) => !/^\/(data|vendor)\//.test(p))) {
      assert.ok(fs.existsSync(path.join(PUBLIC, p, p.endsWith('/') ? 'index.html' : '')), `${page || '/'} asks for ${p}`);
    }
    for (const made of ['/vendor/maplibre-gl.css', '/vendor/overpass-latin.woff2']) assert.ok(asked(page).includes(made), `${page || '/'} reaches ${made}`);
  }
});

test('the opening zoom sits inside its drawing band, never on a boundary (#115)', async () => {
  const { SHEETS, OPENING, OPENING_ZOOM, DRAWINGS, drawingAt } = await import('../public/js/sheets/style.js');
  const opening = DRAWINGS.find((d) => d.id === SHEETS[OPENING].id && d.zoom === SHEETS[OPENING].zoom);
  assert.ok(!DRAWINGS.some((d) => d.zoom === OPENING_ZOOM), 'opening zoom is no drawing\'s boundary zoom');
  assert.equal(drawingAt(OPENING_ZOOM), opening, 'opening zoom draws with the opening sheet');
  const next = DRAWINGS[DRAWINGS.indexOf(opening) + 1];
  assert.ok(OPENING_ZOOM > opening.zoom && OPENING_ZOOM < next.zoom, 'opening zoom is strictly inside the band');
});

test('the front page asks at once for what its opening view needs, and only that', async () => {
  const { SHEETS, OPENING, sheetStyle } = await import('../public/js/sheets/style.js');
  const preloads = [...read('').matchAll(/<link rel="(?:modulepreload|preload)" href="([^"]+)"/g)].map((m) => decodeURIComponent(m[1]));
  // The glyphs: every font a lettering layer at the opening zoom asks for, in the range a name's letters fall in.
  const open = SHEETS[OPENING].zoom;
  const fonts = new Set();
  const collect = (x) => (typeof x === 'string' ? x.startsWith('Overpass ') && fonts.add(x) : Array.isArray(x) && x.forEach(collect));
  for (const l of sheetStyle('light').layers) if (l.type === 'symbol' && (l.minzoom ?? 0) <= open && open < (l.maxzoom ?? 24)) collect(l.layout['text-font']);
  // Fetched by the head's own script and handed to the map (index.html, early; main.js, "early").
  const [, list] = read('').match(/for \(const font of \[([^\]]*)\]\)/) ?? [];
  const glyphs = [...(list ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(glyphs.sort(), [...fonts].sort(), 'the fonts the opening sheet letters with');
  assert.ok(!preloads.some((p) => p.startsWith('/vendor/glyphs/')), 'the glyphs are fetched once, not preloaded as well');
  // The tiles: the page fetches those of the opening view, of the opening sheet and the ground, at the
  // zooms the map drew it from (data-early, scripts/poster.mjs), and no sheet's whole drawing.
  assert.ok(!preloads.some((p) => /^\/data\/sheet-/.test(p)), 'no sheet is fetched whole');
  const early = JSON.parse((read('').match(/<div id="poster"[^>]*\sdata-early="([^"]*)"/)?.[1] ?? '{}').replaceAll('&quot;', '"'));
  const { DRAWINGS, drawingTileZooms } = await import('../public/js/sheets/style.js');
  assert.deepEqual(Object.keys(early).sort(), ['ground', `sheet-${SHEETS[OPENING].id}`], 'the opening sheet and the ground');
  const opening = DRAWINGS.find((d) => d.id === SHEETS[OPENING].id && d.zoom === SHEETS[OPENING].zoom);
  // The poster records the tile zoom the opening view actually loaded (#588): the handoff
  // loads the opening drawing's tiles at its own zoom (drawing-handoff.js updates the
  // manager at floor(drawing.zoom)), clamped to the source's cut. Fetching any other
  // zoom wastes the head start on tiles the map never asks for (sheet-1 was recorded
  // at 9 while the map loads 10, so the opening tiles waited ~250 ms into the window).
  const band = drawingTileZooms(opening);
  const loadedAt = Math.max(band.minzoom, Math.min(band.maxzoom, Math.floor(opening.zoom)));
  assert.equal(early[`sheet-${SHEETS[OPENING].id}`], loadedAt, 'the opening drawing\'s tiles, at the zoom the map loads them');
  assert.equal(early.ground, Math.floor(SHEETS[OPENING].zoom), 'the ground\'s tiles at the opening zoom');
  // Every module the page's script imports statically is in the first-frame bundle
  // (js/sheets/first.js, #587: scripts/bundle-first.mjs), so none waits for the one that
  // names it. The bundle is checked fresh against the sources by scripts/publish-check.mjs
  // and by test/load-speed.test.mjs. Modules main.js loads dynamically after sheetsready
  // (load speed) are in neither the bundle nor the preloads; that lists holds them.
  assert.ok(preloads.includes('/js/sheets/first.js'), 'the first-frame bundle is preloaded');
  assert.ok(preloads.includes('/vendor/maplibre-gl.mjs'), 'maplibre is preloaded beside it');
});

test('the sheets\' style is a valid MapLibre style in both themes, every sheet\'s sizes filled in (#152)', async () => {
  const { sheetStyle } = await import('../public/js/sheets/style.js');
  const { validateStyleMin } = await import('@maplibre/maplibre-gl-style-spec');
  for (const theme of ['light', 'dark']) {
    const errors = validateStyleMin(sheetStyle(theme, ['Union Station'], ['#57C1E9', '#C4D600']));
    assert.deepEqual(errors.map((e) => e.message), [], theme);
  }
});

test('every sheet and its route lines are tiles cut when the site is published; the route lines show only for a pick', async () => {
  const { SHEETS, sheetStyle, tilesUrl, tileZooms, TILE_LAYER } = await import('../public/js/sheets/style.js');
  for (const routeLines of [false, true]) {
    const style = sheetStyle('dark', [], [], { routeLines });
    for (const [i, s] of SHEETS.entries()) {
      for (const set of ['sheet', 'routes']) {
        // The sheet's features carry their station placing as the feature id, for feature-state (#1076).
        assert.deepEqual(style.sources[`${set}-${s.id}`], { type: 'vector', tiles: [tilesUrl(`${set}-${s.id}`)], ...(set === 'sheet' ? { promoteId: 'nid' } : {}), ...tileZooms(i) });
        const layers = style.layers.filter((l) => l.source === `${set}-${s.id}`);
        assert.ok(layers.length && layers.every((l) => l['source-layer'] === TILE_LAYER), `${set}-${s.id}'s layers read its tiles`);
        if (set === 'routes') assert.ok(layers.every((l) => l.layout.visibility === (routeLines ? 'visible' : 'none')), `routes-${s.id} only for a pick`);
      }
    }
  }
});

test('a list a feature carries is looked up from the build\'s table, as the tiles name it', async () => {
  const { sheetStyle, listKey } = await import('../public/js/sheets/style.js');
  const lists = { offset: [[0, -1.2], [0.5, 0]] };
  const style = sheetStyle('light', [], [], { lists });
  const offsets = style.layers.filter((l) => /^(sheet|routes)-/.test(l.source) && JSON.stringify(l.layout ?? {}).includes('"offset"')).map((l) => l.layout['text-offset']);
  assert.ok(offsets.length, 'some layer sets its text off by a list');
  for (const o of offsets) assert.deepEqual(o, ['match', ['get', 'offset'], listKey([0, -1.2]), ['literal', [0, -1.2]], listKey([0.5, 0]), ['literal', [0.5, 0]], ['literal', [0, 0]]]);
});

test('the front page shows the rail lines drawing in, drawn in the page itself, while the map loads', async () => {
  const html = read('');
  const [, view] = html.match(/<div id="poster" data-view="([^"]*)" data-drawing="[^"]*"[^>]*>/) ?? [];
  assert.match(view ?? '', /^\d+(\.\d+)?\/-?\d+\.\d+\/-?\d+\.\d+$/, 'the opening view');
  // Nothing to download before the map can start (#222): the sketch is part of the page.
  const poster = html.slice(html.indexOf('<div id="poster"'), html.indexOf('<p id="loading"'));
  const svg = poster.match(/<svg id="sketch"[^>]*aria-hidden="true"[^>]*>([\s\S]*?)<\/svg>/)?.[1];
  assert.ok(svg, 'the sketch, hidden from screen readers');
  // A group per rail line with its colour in both themes: the line faint, and its timed runs.
  const groups = [...svg.matchAll(/<g style="--l:(#[0-9a-f]{6});--d:(#[0-9a-f]{6})"><path class="base" d="M[-\d. M]+"\/>((?:<path style="--t:\d+" d="M[-\d. ]+"\/>)+)<\/g>/gi)];
  assert.ok(groups.length >= 1 && groups.length === (svg.match(/<g /g) ?? []).length, 'every rail line, with its colour in both themes and its runs');
  assert.doesNotMatch(poster, /\b(?:src|href)=/, 'no file of its own');
  assert.doesNotMatch(html, /\/poster\//, 'the page asks for no loading picture');
  assert.match(html, /<p id="loading" role="status"><span>Loading…<\/span><\/p>/);
  assert.match(html, /@media \(prefers-reduced-motion: no-preference\) \{\s*#poster:not\(\.settled, \.gone\) #sketch path:not\(\.base\) \{ animation: sketch-ink [^;]+ backwards; \}/);
  assert.doesNotMatch(html, /stroke-dashoffset|#loading span[^{}]*\{[^}]*animation:/, 'no continuous animation on the loading overlay');
  // It is of the built rail lines and opening view, when they are here (scripts/sketch.mjs; the publish check too).
  if (fs.existsSync(path.join(PUBLIC, 'data', 'routes.geojson'))) {
    const { sketch } = await import('../scripts/sketch.mjs');
    assert.equal(html.match(/<svg id="sketch"[\s\S]*?<\/svg>/)[0], await sketch(), 'run node scripts/sketch.mjs');
  }
  assert.match(html, /<button id="in" aria-label="Zoom in">/);
  assert.match(html, /<button id="out" aria-label="Zoom out">/);
  assert.match(html, /<button id="whole"[^>]+aria-label="Show whole district"/);
});

test('the front page works at any address the host answers with it', () => {
  // The site has no 404 page, so Cloudflare answers a path it does not have (the old /sheets/) with the front page.
  for (const ref of refs('')) assert.ok(ref.startsWith('/'), `${ref} is asked for from the root`);
});

test('shared browser modules find their files from their scripts', () => {
  const dir = path.join(PUBLIC, 'js');
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(dir, name), 'utf8');
    // A fetch, or an address handed to the map (a layer's data, the glyphs), that starts at the page.
    assert.doesNotMatch(code, /fetch\(\s*['"`](?!https?:|\/)|['"`](?:data|vendor|css|js)\/|document\.baseURI/, `${name} reads a file beside the page`);
  }
});

test('Classic-only checks accept archived maps and reject the current sheet map', async (t) => {
  const classic = '<script type="module" src="../js/main.js"></script>';
  const sheets = '<script type="module" src="/js/sheets/main.js"></script>';
  const sites = {
    'http://archive': { '/': sheets, '/classic/': classic },
    'http://old': { '/': classic, '/classic/': classic },
    'http://current': { '/': sheets, '/classic/': sheets },
  };
  t.mock.method(globalThis, 'fetch', async (u) => {
    const { origin, pathname } = new URL(u);
    if (!sites[origin]) throw new Error('unreachable');
    const body = sites[origin][pathname];
    return { ok: body !== undefined, text: async () => body };
  });
  assert.equal(await mapPath('http://archive'), '/classic/');
  assert.equal(await mapPath('http://old'), '/', 'a host that answers a missing page with its front page');
  await assert.rejects(mapPath('http://current'), /Classic map/);
  await assert.rejects(mapPath('http://down'), /Classic map/);
});

test('current-map tools resolve the sheet map and never silently substitute Classic', async (t) => {
  const classic = '<script type="module" src="../js/main.js"></script>';
  const sheets = '<link rel="modulepreload" href="/js/sheets/first.js">';
  const sites = {
    'http://archive-sheet': { '/': sheets, '/classic/': classic },
    'http://sheet-only': { '/': sheets, '/classic/': sheets },
    'http://classic-only': { '/': classic, '/classic/': classic },
    'http://classic-root': { '/': classic },
  };
  t.mock.method(globalThis, 'fetch', async (u) => {
    const { origin, pathname } = new URL(u);
    if (!sites[origin]) throw new Error('unreachable');
    const body = sites[origin][pathname];
    return { ok: body !== undefined, text: async () => body };
  });
  assert.equal(await sheetPath('http://archive-sheet'), '/', 'the sheet map stays at the root beside the archive');
  assert.equal(await sheetPath('http://sheet-only'), '/');
  await assert.rejects(sheetPath('http://classic-only'), /current sheet map/, 'Classic is not a fallback');
  await assert.rejects(sheetPath('http://classic-root'), /current sheet map/, 'nor is a Classic-only build');
  await assert.rejects(sheetPath('http://down'), /current sheet map/);
  assert.equal(await mapPath('http://archive-sheet'), '/classic/', 'Classic stays explicit on archive servers');
});

test("the checks' in-page helpers ask for the site's files from its root, wherever the map's page is", () => {
  const code = fs.readFileSync(fileURLToPath(new URL('../qa/lib/inpage.js', import.meta.url)), 'utf8');
  assert.doesNotMatch(code, /(?:fetch|import)\(\s*['"`](?!https?:|\/)/);
});

test('every script the pages run parses as a module (#152: a name declared twice stopped the page)', async () => {
  const { execFileSync } = await import('node:child_process');
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith('.js') ? [path.join(dir, d.name)] : []));
  for (const file of walk(path.join(PUBLIC, 'js'))) {
    assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }), path.relative(PUBLIC, file));
  }
});

test('continuous drawings have exclusive bands, tiled sources and continuous rail pitch', async () => {
  const { DRAWINGS, SHEETS, drawingAt, drawingTileZooms, sheetStyle } = await import('../public/js/sheets/style.js');
  const { SIZES } = await import('../scripts/lib/sheets.mjs');
  const { validateStyleMin, createPropertyExpression, latest } = await import('@maplibre/maplibre-gl-style-spec');
  assert.deepEqual(DRAWINGS.map((d) => d.zoom), [8.75, 10, 11, 12, 13, 14, 15, 16]);

  const read = (property, spec, zoom, properties = {}) => {
    const value = createPropertyExpression(property, 'test', spec);
    assert.equal(value.result, 'success');
    return value.value.evaluate({ zoom }, { properties });
  };
  for (const theme of ['light', 'dark']) {
    const style = sheetStyle(theme, [], ['#ffffff'], { continuous: true, routeLines: true });
    assert.deepEqual(validateStyleMin(style).map((e) => e.message), []);
    for (const [i, at] of DRAWINGS.entries()) {
      const next = DRAWINGS[i + 1];
      const layer = (name, drawing = at) => style.layers.find((l) => l.id === `${name}-${drawing.id}`);
      const rail = layer('rail');
      assert.equal(rail.minzoom, i ? at.zoom : 0);
      assert.equal(rail.maxzoom, next?.zoom ?? 24);
      assert.deepEqual(drawingAt(at.zoom), at);
      if (next) assert.deepEqual(drawingAt(next.zoom - 0.01), at);
      for (const set of ['sheet', 'routes']) {
        const source = style.sources[`${set}-${at.id}`];
        assert.equal(source.type, 'vector');
        assert.ok(source.minzoom <= source.maxzoom);
        if (i) assert.ok(source.minzoom <= Math.floor(at.zoom) - 1, 'tiles can start loading before the boundary');
        // 4a1bdc8b (#523, #532): only wide drawings (zoom ≤12) are cut a level finer,
        // to the last whole zoom they serve; closer drawings cut one under their own.
        assert.equal(source.maxzoom, drawingTileZooms(at).maxzoom, 'tiles retain precision through the last served zoom');
      }
      const zoom = at.zoom + 0.5;
      const width = read(rail.paint['line-width'], latest.paint_line['line-width'], zoom);
      const pitch = read(rail.paint['line-offset'], latest.paint_line['line-offset'], zoom, { slot: 1 });
      const other = read(rail.paint['line-offset'], latest.paint_line['line-offset'], zoom, { slot: -1 });
      assert.ok(pitch > width);
      assert.equal(pitch, -other);
      const anchor = SHEETS.findLast((s) => s.zoom <= zoom);
      const upper = SHEETS.find((s) => s.zoom >= zoom) ?? anchor;
      const t = anchor === upper ? 0 : (zoom - anchor.zoom) / (upper.zoom - anchor.zoom);
      const atPitch = (s) => SIZES.rail[s.id] + SIZES.gap[s.id];
      assert.ok(Math.abs(pitch - (atPitch(anchor) + (atPitch(upper) - atPitch(anchor)) * t)) < 1e-9);
      if (next) {
        const spec = latest.paint_line['line-width'];
        assert.equal(read(rail.paint['line-width'], spec, next.zoom), read(layer('rail', next).paint['line-width'], spec, next.zoom));
      }
    }
    const ring = style.layers.find((l) => l.id === 'stop-4').paint['circle-radius'];
    const spec = latest.paint_circle['circle-radius'];
    assert.ok(read(ring, spec, 16) < read(ring, spec, 16.25));
    assert.equal(read(ring, spec, 16.5), 4);
  }
});
