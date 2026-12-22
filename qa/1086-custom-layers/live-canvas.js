// Vehicle markers drawn as MapLibre custom layers (#1086): a feed update writes no symbol
// bucket, so it costs no placement pass and the map redraws once.
//
// A marker layer draws one kind of image (a route capsule, its pointer, a round dot) at each
// vehicle's reported point. The instances (position, size, turn, offset, image, opacity) are
// built in JavaScript only when the feed data changes; pan and zoom touch nothing but the
// frame matrix, and a zoom ramp is one uniform, so a gesture runs no per-vehicle code.
//
// Images are packed into one atlas texture per page and drawn in one instanced call per layer.

// ---- the image atlas: every marker image, shelf-packed into one RGBA texture
export const ATLAS_SIZE = 2048;
/** Packs marker images (canvas ImageData: {width, height, data}) into one square atlas.
 * Entries never move, so a UV already handed to a layer stays valid as new images arrive. */
export class MarkerAtlas {
  constructor(size = ATLAS_SIZE) {
    this.size = size;
    this.entries = new Map(); // name -> { uv, image }
    this.data = new Uint8ClampedArray(size * size * 4);
    this.x = 0; this.y = 0; this.row = 0;
    this.rect = null; // the part changed since the texture was last uploaded
    this.texture = null; this.gl = null;
  }
  uv(name) { return this.entries.get(name)?.uv ?? null; }
  has(name) { return this.entries.has(name); }
  /** Adds `image` under `name` (already present is a no-op). Returns its UV rect, or null when
   * it cannot be packed (the marker is then not drawn this pass, as a missing icon is). */
  add(name, image) {
    if (!name || !image?.data || !(image.width > 0) || !(image.height > 0)) return null;
    const had = this.entries.get(name);
    if (had) return had.uv;
    const { width: w, height: h, data } = image;
    if (w > this.size || h > this.size) return null;
    if (this.x + w > this.size) { this.x = 0; this.y += this.row + 1; this.row = 0; }
    if (this.y + h > this.size) return null;
    for (let row = 0; row < h; row++) this.data.set(data.subarray(row * w * 4, (row + 1) * w * 4), ((this.y + row) * this.size + this.x) * 4);
    const uv = [this.x / this.size, this.y / this.size, (this.x + w) / this.size, (this.y + h) / this.size];
    this.entries.set(name, { uv, image });
    const r = this.rect;
    this.rect = r ? { x0: Math.min(r.x0, this.x), y0: Math.min(r.y0, this.y), x1: Math.max(r.x1, this.x + w), y1: Math.max(r.y1, this.y + h) }
      : { x0: this.x, y0: this.y, x1: this.x + w, y1: this.y + h };
    this.x += w + 1; // a transparent pixel between neighbours: linear sampling never reaches across
    this.row = Math.max(this.row, h);
    return uv;
  }
  /** The changed rectangle since the last call, in atlas pixels, or null. */
  takeRect() {
    const r = this.rect;
    this.rect = null;
    if (!r) return null;
    const w = r.x1 - r.x0, h = r.y1 - r.y0, out = new Uint8Array(w * h * 4);
    for (let row = 0; row < h; row++) {
      const at = ((r.y0 + row) * this.size + r.x0) * 4;
      out.set(new Uint8Array(this.data.buffer, this.data.byteOffset + at, w * 4), row * w * 4);
    }
    return { ...r, w, h, data: out };
  }
  /** The atlas texture, created on first draw and kept up to date with the packed images. */
  textureOf(gl) {
    if (!this.texture || this.gl !== gl) {
      this.texture = gl.createTexture();
      this.gl = gl;
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.size, this.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(this.data.buffer, this.data.byteOffset, this.data.byteLength));
      this.rect = null;
      return this.texture;
    }
    const r = this.takeRect();
    if (r) {
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x0, r.y0, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, r.data);
    }
    return this.texture;
  }
}

// ---- the layer: instances from the data, one instanced draw from the GPU
const FLOATS = 12; // centre(2) half(2) turn(1) offset(2) uv(4) opacity(1)
const STRIDE = FLOATS * 4;

const vertex = (prelude, define) => `#version 300 es
${prelude}
${define}
layout(location=0) in vec2 a_corner;
layout(location=1) in vec2 a_center;
layout(location=2) in vec2 a_half;
layout(location=3) in float a_turn;
layout(location=4) in vec2 a_offset;
layout(location=5) in vec4 a_uv;
layout(location=6) in float a_opacity;
uniform vec2 u_view;
uniform float u_ramp;
uniform float u_fade;
out vec2 v_uv;
out float v_opacity;
void main() {
  vec4 c = projectTile(a_center);
  float s = sin(a_turn), k = cos(a_turn);
  vec2 p = a_corner * a_half * u_ramp;
  p += a_offset * u_ramp;
  p = vec2(p.x * k - p.y * s, p.x * s + p.y * k);
  vec2 clip = c.xy + vec2(p.x * 2.0 / u_view.x, -p.y * 2.0 / u_view.y) * c.w;
  gl_Position = vec4(clip, 0.0, c.w);
  v_uv = mix(a_uv.xy, a_uv.zw, (a_corner + 1.0) * 0.5);
  v_opacity = a_opacity * u_fade;
}`;
const fragment = `#version 300 es
precision mediump float;
uniform sampler2D u_image;
in vec2 v_uv;
in float v_opacity;
out vec4 outColor;
void main() {
  vec4 t = texture(u_image, v_uv);
  outColor = vec4(t.rgb * t.a, t.a) * v_opacity; // premultiplied, the map's blend mode
}`;

const shared = new WeakMap(); // gl -> { program, corners, uniforms }
function setup(gl, args) {
  let s = shared.get(gl);
  if (s) return s;
  const mk = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
  const program = gl.createProgram();
  gl.attachShader(program, mk(gl.VERTEX_SHADER, vertex(args.shaderData.vertexShaderPrelude, args.shaderData.define)));
  gl.attachShader(program, mk(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  s = { program, corners, uniforms: {} };
  for (const name of ['u_view', 'u_ramp', 'u_fade', 'u_image', 'u_projection_matrix']) s.uniforms[name] = gl.getUniformLocation(program, name);
  shared.set(gl, s);
  return s;
}

/** The zoom ramp's factor at `zoom` (linear between stops, flat after the last). */
export function rampAt(ramp, zoom) {
  if (!ramp?.length) return 1;
  if (ramp.length === 1 || zoom <= ramp[0][0]) return ramp[0][1];
  for (let i = 1; i < ramp.length; i++) {
    if (zoom > ramp[i][0]) continue;
    const [z0, v0] = ramp[i - 1], [z1, v1] = ramp[i];
    return z1 === z0 ? v1 : v0 + (v1 - v0) * (zoom - z0) / (z1 - z0);
  }
  return ramp.at(-1)[1];
}

/**
 * One marker layer: `spec` is
 *   { id, filter(p), image(p), size(p), offset(p) -> [x, y], turn(p) -> degrees, scale(p),
 *     opacity(p), order(p), ramp: [[zoom, factor]], fade() -> 0..1 }
 * `data()` returns the decorated features ({ geometry: Point, properties }) drawn now, and
 * `map` and `atlas` are the live map and its image atlas. Returns the custom layer object;
 * per-drawing copies share the same instance buffer through `render`.
 */
export function markerLayer(spec, { data, atlas, map, fade = null }) {
  const inst = {
    spec, atlas, map, fade,
    rows: [], count: 0, buffer: null, vao: null, capacity: 0, dirty: true, fallback: false,
  };
  // Every matching feature, in draw order, as one interleaved instance each.
  inst.update = () => {
    const rows = [];
    for (const f of data()) {
      const p = f.properties;
      if (!spec.filter(p, f)) continue;
      const name = spec.image(p, f);
      const uv = name ? atlas.uv(name) : null;
      if (!uv) { if (!inst.fallback) inst.fallback = true; continue; }
      const scale = spec.scale?.(p, f) ?? 1;
      const [hw, hh] = spec.size(p, f);
      const [ox, oy] = spec.offset?.(p, f) ?? [0, 0];
      rows.push({ p, f, uv, hw: hw * scale, hh: hh * scale, ox: ox * scale, oy: oy * scale, turn: (spec.turn?.(p, f) ?? 0) * Math.PI / 180, opacity: spec.opacity?.(p, f) ?? 1, order: spec.order?.(p, f) ?? 0 });
    }
    rows.sort((a, b) => a.order - b.order);
    inst.rows = rows;
    inst.count = rows.length;
    inst.dirty = true;
  };
  inst.upload = (gl) => {
    if (!inst.dirty) return;
    inst.dirty = false;
    const need = Math.max(1, inst.count) * STRIDE;
    if (!inst.buffer) inst.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, inst.buffer);
    if (need > inst.capacity) { inst.capacity = Math.max(need, inst.capacity * 2, 4096); gl.bufferData(gl.ARRAY_BUFFER, inst.capacity, gl.DYNAMIC_DRAW); }
    if (!inst.count) return;
    const out = new Float32Array(inst.count * FLOATS);
    let i = 0;
    for (const r of inst.rows) {
      const [cx, cy] = mercator(r.f.geometry.coordinates);
      out[i++] = cx; out[i++] = cy;
      out[i++] = r.hw; out[i++] = r.hh;
      out[i++] = r.turn;
      out[i++] = r.ox; out[i++] = r.oy;
      out[i++] = r.uv[0]; out[i++] = r.uv[1]; out[i++] = r.uv[2]; out[i++] = r.uv[3];
      out[i++] = r.opacity;
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, out);
  };
  inst.render = (gl, args) => {
    if (!inst.count) return;
    const s = setup(gl, args);
    gl.useProgram(s.program);
    const canvas = map.getCanvas();
    gl.uniform2f(s.uniforms.u_view, canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height);
    gl.uniform1f(s.uniforms.u_ramp, rampAt(spec.ramp, map.getZoom()));
    gl.uniform1f(s.uniforms.u_fade, fade?.() ?? 1);
    gl.uniformMatrix4fv(s.uniforms.u_projection_matrix, false, new Float32Array(args.defaultProjectionData.mainMatrix));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlas.textureOf(gl));
    gl.uniform1i(s.uniforms.u_image, 0);
    if (!inst.vao) {
      inst.vao = gl.createVertexArray();
      gl.bindVertexArray(inst.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, s.corners);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      inst.upload(gl); // binds the instance buffer
      const attrs = [[1, 2, 0], [2, 2, 2], [3, 1, 4], [4, 2, 5], [5, 4, 7], [6, 1, 11]];
      for (const [at, n, off] of attrs) {
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, n, gl.FLOAT, false, STRIDE, off * 4);
        gl.vertexAttribDivisor(at, 1);
      }
    } else {
      gl.bindVertexArray(inst.vao);
      inst.upload(gl);
    }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, inst.count);
    gl.bindVertexArray(null);
  };
  inst.update();
  return {
    id: spec.id, type: 'custom', renderingMode: '2d', ...(spec.minzoom != null ? { minzoom: spec.minzoom } : {}), ...(spec.maxzoom != null ? { maxzoom: spec.maxzoom } : {}),
    onAdd(map2) { inst.map = map2; },
    render: (gl, args) => inst.render(gl, args),
    // what the tests and live.js read back
    marker: inst,
  };
}

/** LngLat to MapLibre's world mercator [0, 1] (the projection `projectTile` takes). */
export function mercator([lon, lat]) {
  const x = (lon + 180) / 360;
  const s = Math.sin(lat * Math.PI / 180);
  return [x, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
}
