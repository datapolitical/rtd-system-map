// Link the GL programs a drawing handoff will need in the map's own context, one program
// at a time (#885). The worker prewarm (index.html) compiles the shaders early,
// but MapLibre still links each program the first time it draws a layer, and the first
// pinch into drawing 4 linked five of them in one frame (236 ms on an iPhone 17 Pro).
// Building the same (shader, layer configuration) pairs ahead of time fills MapLibre's
// program cache, so the handoff finds them linked and only binds them.
//
// The pair of drawings is the active one and its neighbour (the fade window draws both).
// A layer's ProgramConfiguration is made by borrowing the real ProgramConfigurationSet
// class from a live bucket, so the cache key is exactly the one the bucket will ask for.
// Everything is best effort: a MapLibre change that removes an internal leaves the map
// as it was (test/maplibre-internals.test.mjs names what is used here).
import { DRAWINGS } from './style.js';

const suffixOf = (id) => id.slice(id.lastIndexOf('-') + 1);
const isDrawingLayer = (layer) => DRAWINGS.some((d) => String(d.id) === suffixOf(layer.id));

function layersOf(map) {
  const layers = map.style?._layers;
  if (layers instanceof Map) return [...layers.values()];
  return Array.isArray(layers) ? layers : Object.values(layers ?? {});
}

function valueOf(prop) {
  return prop && typeof prop.constantOr === 'function' ? prop.constantOr(null) : prop ?? null;
}

/** The shader variants a layer can draw with: `name` as MapLibre names the program, and
 *  `props` saying which half of a symbol's paint configuration it draws (text, icon, or
 *  the layer's only configuration for lines, circles and fills). */
export function variantsOf(layer) {
  if (layer.type === 'symbol') {
    const out = [];
    const text = layer.layout?.get('text-field');
    const icon = layer.layout?.get('icon-image');
    const fit = valueOf(layer.layout?.get('icon-text-fit'));
    if (text !== undefined && text !== null) out.push({ name: text && icon && fit !== 'none' ? 'symbolTextAndIcon' : 'symbolSDF', props: 'text' });
    if (icon !== undefined && icon !== null) {
      // An SDF icon draws with the SDF program and a bitmap icon with the icon one;
      // which one the bucket chooses is known only once its images are resolved, so
      // both are offered and the unused one costs a cache lookup.
      out.push({ name: 'symbolIcon', props: 'icon' });
      out.push({ name: 'symbolSDF', props: 'icon' });
    }
    return out;
  }
  if (layer.type === 'line') {
    const dash = valueOf(layer.paint?.get('line-dasharray'));
    const pattern = valueOf(layer.paint?.get('line-pattern'));
    const gradient = valueOf(layer.paint?.get('line-gradient'));
    return [{ name: pattern ? 'linePattern' : dash && gradient ? 'lineGradientSDF' : dash ? 'lineSDF' : gradient ? 'lineGradient' : 'line', props: 'paint' }];
  }
  return [{ name: layer.type, props: 'paint' }];
}

export function prewarmPrograms(map, { later = (fn) => setTimeout(fn, 0) } = {}) {
  let generation = 0;
  let pairKey = null;
  let queue = [];
  let pending = null;
  let setCtor = null;
  const seen = new Set();

  const cancel = () => {
    if (pending == null) return;
    clearTimeout(pending);
    pending = null;
  };

  const configurationSet = () => {
    if (setCtor) return setCtor;
    const layers = layersOf(map);
    for (const manager of Object.values(map.style?.tileManagers ?? {})) {
      for (const id of manager.getIds?.() ?? []) {
        const tile = manager.getTileByID?.(id);
        for (const layer of layers) {
          if (layer.source !== manager.id) continue;
          const bucket = tile?.getBucket?.(layer);
          if (bucket?.programConfigurations) { setCtor = bucket.programConfigurations.constructor; return setCtor; }
        }
      }
    }
    return null;
  };

  const plan = (drawing) => {
    const at = DRAWINGS.indexOf(drawing);
    if (at < 0) return [];
    const pair = [drawing, DRAWINGS[at + 1] ?? DRAWINGS[at - 1]].filter(Boolean);
    const ids = new Set(pair.map((d) => String(d.id)));
    const low = Math.min(...pair.map((d) => d.zoom)) - 0.5;
    const high = Math.max(...pair.map((d) => d.zoom)) + 0.5;
    const out = [], seenHere = new Set();
    for (const layer of layersOf(map)) {
      const drawingLayer = isDrawingLayer(layer);
      if (drawingLayer && !ids.has(suffixOf(layer.id))) continue;
      // A shared layer (ground, landmarks, route ends) only matters where its own
      // band meets this handoff; the rest of the style's zoom range is not warmed.
      if (!drawingLayer && ((layer.minzoom ?? 0) > high || (layer.maxzoom ?? 24) < low)) continue;
      for (const variant of variantsOf(layer)) {
        const key = `${layer.id}|${variant.name}|${variant.props}`;
        if (seenHere.has(key)) continue;
        seenHere.add(key);
        out.push({ layerId: layer.id, drawing, ...variant });
      }
    }
    return out;
  };

  const pump = (mine) => {
    pending = null;
    if (mine !== generation || !queue.length) return;
    if (map.isMoving?.()) { pairKey = null; return; }
    let linked = false, looked = 0;
    while (queue.length && !linked && looked < 200) {
      // Cache hits are cheap: drain them in this step. A real link is the expensive call
      // (tens of ms on a phone), so at most one per step, then yield to the page again.
      looked++;
      const next = queue.shift();
      try {
        const set = configurationSet();
        const layer = layersOf(map).find((l) => l.id === next.layerId);
        const cache = map.painter?.programCache;
        const projection = map.style?.projection;
        if (set && layer && cache && projection) {
          const filter = next.props === 'text' ? (p) => p.startsWith('text') : next.props === 'icon' ? (p) => p.startsWith('icon') : undefined;
          const configuration = new set([layer], Math.floor(next.drawing.zoom), filter).get(layer.id);
          const variant = { name: projection.shaderVariantName, define: projection.shaderDefine, prelude: projection.shaderPreludeCode };
          const key = next.name + configuration.cacheKey + `/${variant.name}` +
            (map.showOverdrawInspector ? '/overdraw' : '') + (map.terrain ? '/terrain' : '');
          if (!cache.programs[key]) {
            cache.getProgram({ name: next.name, programConfiguration: configuration, projectionShaderVariant: variant, showOverdrawInspector: false, useTerrain: false, defines: [] });
            linked = true;
          }
        }
      } catch { /* best effort: the pinch links what this did not */ }
    }
    if (queue.length) pending = later(() => pump(mine));
  };

  const schedule = (drawing, force = false) => {
    const at = DRAWINGS.indexOf(drawing);
    // Only the deepest handoff is prepared (#885): the first pinch into drawing 4
    // linked five programs in one frame. Earlier drawings are left to their pinch.
    if (at < DRAWINGS.length - 2) return;
    const key = [drawing.id, DRAWINGS[at + 1]?.id ?? DRAWINGS[at - 1]?.id].sort().join(',');
    if (key !== pairKey) {
      pairKey = key;
      generation++;
      cancel();
      queue = [];
      seen.clear();
    } else if (!force && pending == null && !queue.length) return;
    // Layers can arrive after the first idle (main.js installs the other drawings
    // a frame after load): every schedule adds what the plan has not seen yet.
    for (const next of plan(drawing)) {
      const k = `${next.layerId}|${next.name}|${next.props}`;
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push(next);
    }
    if (queue.length && pending == null) pending = later(() => pump(generation));
  };

  return { schedule, state: () => ({ generation, pairKey, queued: queue.length, pending: pending != null }) };
}
