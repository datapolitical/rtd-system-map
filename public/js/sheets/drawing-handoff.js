// Stage the incoming drawing in MapLibre's own tile managers. The worker can
// prepare its lines and labels early. The renderer and symbol placement use
// one drawing at a time, even when the camera has crossed its nominal band.
import { DRAWINGS, drawingAt } from './style.js';

export const drawingSource = /^(?:sheet|routes)-(.+)$/;

function warm(needed, target, active, moving) {
  const index = DRAWINGS.indexOf(target);
  // Keep both neighbours ready for a reversal. If the camera skips ahead
  // while tiles are loading, finish the next step up from the visible drawing.
  for (const drawing of DRAWINGS.slice(Math.max(0, index - 1), index + 2)) needed.add(drawing);
  const following = DRAWINGS[DRAWINGS.indexOf(active) + 1];
  if (following && following.zoom < target.zoom) needed.add(following);
  // Keep coarse coverage on a multi-band jump. The opening drawing has
  // local lettering even when the district drawing's labels are offscreen.
  if (moving) {
    needed.add(DRAWINGS[0]);
    needed.add(DRAWINGS[1]);
  }
}

// Start looking for the next drawing a little before its canonical tile
// zoom. Limit the amount of higher-detail data requested from a wide view.
const canCover = (drawing, zoom) => drawing.whole || zoom >= drawing.zoom - 1.25;

function coversViewport(manager) {
  if (!manager.used) return false;
  // MapLibre can hold tiles for symbol fade after they leave the viewport.
  const tiles = manager.getIds().map((id) => manager.getTileByID(id)).filter((tile) => !tile.holdingForSymbolFade());
  return tiles.length > 0 && tiles.every((tile) => tile.hasData());
}

export function drawingHandoff(map, initial, { canWarm, routesVisible }) {
  let active = initial;
  let layers = new Map();

  function show(drawing) {
    active = drawing;
    for (const [id, group] of layers) {
      for (const layer of group) layer.minzoom = id === active.id ? 0 : 24;
    }
  }

  function attachLayers(specs) {
    for (const { id, source } of specs) {
      const match = drawingSource.exec(source ?? '');
      if (!match) continue;
      const layer = map.getLayer(id);
      if (!layer) continue;
      const drawing = Number(match[1]);
      if (!layers.has(drawing)) layers.set(drawing, []);
      const group = layers.get(drawing);
      if (group.includes(layer)) continue;
      // Only the live layer's gate changes. Keep the worker's wide range
      // when MapLibre serializes layers again (for example, on a route pick).
      const serialize = layer.serialize.bind(layer);
      layer.serialize = () => ({ ...serialize(), minzoom: 0 });
      group.push(layer);
    }
    show(active);
  }

  map.on('style.load', () => {
    const style = map.style;
    const updateSources = style._updateSources.bind(style);
    const managers = style.tileManagers;
    for (const drawing of DRAWINGS) {
      for (const set of ['sheet', 'routes']) {
        const manager = managers[`${set}-${drawing.id}`];
        const tilesIn = manager.tilesIn.bind(manager);
        // MapLibre's feature index includes prepared tiles regardless of the
        // live layer's zoom gate. Picking and QA should see only visible ink.
        manager.tilesIn = (...args) => drawing === active ? tilesIn(...args) : [];
        const update = manager.update.bind(manager);
        manager.update = (camera, ...args) => {
          if (!manager.used) return update(camera, ...args);
          // Select stable overscaled tile IDs for each drawing. Keep the
          // real camera matrices for coverage, and parse the buckets at the
          // drawing's zoom so warmed tiles are ready to paint at its boundary.
          update({ ...camera, zoom: Math.floor(drawing.zoom) }, ...args);
          manager.projectedCamera = camera;
        };
      }
    }
    layers = new Map();
    attachLayers(map.getStyle().layers);
    // MapLibre sets manager.used from visible layers before this call. Add
    // the staged sources before tile selection, then choose the drawing
    // before the same frame's symbol placement and paint.
    style._updateSources = (camera, coordinates) => {
      const target = drawingAt(camera.zoom);
      const needed = new Set([active, target]);
      if (canWarm()) warm(needed, target, active, map.isMoving() || active !== target);
      const routes = routesVisible();
      for (const drawing of DRAWINGS) {
        const { id } = drawing;
        const used = needed.has(drawing) && layers.has(id) && canCover(drawing, camera.zoom);
        managers[`sheet-${id}`].used = used;
        managers[`routes-${id}`].used = used && routes;
      }
      updateSources(camera, coordinates);

      const covered = ({ id }) => layers.has(id) && coversViewport(managers[`sheet-${id}`]) &&
        (!routes || coversViewport(managers[`routes-${id}`]));
      if (target === active && covered(active)) return;
      const eligible = [...needed].filter((drawing) => drawing.zoom <= target.zoom);
      const best = eligible.sort((a, b) => b.zoom - a.zoom).find(covered);
      if (best && (best === target || best.zoom > active.zoom || !covered(active))) show(best);
    };
  });

  return { active: () => active, attachLayers };
}
