// A small QR Code encoder (byte mode, version 3, error correction M), enough for one URL.
// The format and Reed-Solomon code are from ISO/IEC 18004. No dependencies.

const VERSION = 3;
const SIZE = VERSION * 4 + 17;
const DATA_CODEWORDS = 44;
const EC_CODEWORDS = 26;

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
const mul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function generator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= mul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function remainder(data, degree) {
  const gen = generator(degree);
  const out = new Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ out[0];
    out.shift();
    out.push(0);
    if (factor !== 0) for (let i = 0; i < degree; i++) out[i] ^= mul(gen[i + 1], factor);
  }
  return out;
}

function bitsFor(text) {
  const bytes = [...Buffer.from(text, 'utf8')];
  const bits = [];
  const put = (value, count) => { for (let i = count - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  put(0b0100, 4);
  put(bytes.length, 8);
  for (const byte of bytes) put(byte, 8);
  const capacity = DATA_CODEWORDS * 8;
  if (bits.length > capacity) throw new Error(`QR: ${bytes.length} bytes do not fit version ${VERSION}-M`);
  for (let i = 0; i < 4 && bits.length < capacity; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0; out.length < DATA_CODEWORDS; pad++) out.push(pad % 2 ? 0x11 : 0xec);
  return out;
}

function codewords(text) {
  const data = bitsFor(text);
  return [...data, ...remainder(data, EC_CODEWORDS)];
}

function formatBits(mask) {
  const data = (0 << 3) | mask; // error correction M
  let bits = data << 10;
  for (let i = 4; i >= 0; i--) if ((bits >> (i + 10)) & 1) bits ^= 0x537 << i;
  return ((data << 10) | bits) ^ 0x5412;
}

const maskFn = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r * c) % 3) + ((r + c) % 2)) % 2 === 0,
];

function baseMatrix() {
  const m = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  const finder = (row, col) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      if (row + r < 0 || row + r >= SIZE || col + c < 0 || col + c >= SIZE) continue;
      m[row + r][col + c] = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6)) || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
    }
  };
  finder(0, 0); finder(SIZE - 7, 0); finder(0, SIZE - 7);
  for (let i = 8; i < SIZE - 8; i++) {
    if (m[i][6] === null) m[i][6] = i % 2 === 0;
    if (m[6][i] === null) m[6][i] = i % 2 === 0;
  }
  // Version 3's one alignment pattern, at (22, 22).
  for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) {
    if (m[22 + r][22 + c] !== null) continue;
    m[22 + r][22 + c] = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
  }
  return m;
}

function withFormat(m, mask) {
  const bits = formatBits(mask);
  const bit = (i) => ((bits >> i) & 1) === 1;
  for (let v = 0; v < 15; v++) {
    const value = bit(v);
    if (v < 6) m[v][8] = value;
    else if (v < 8) m[v + 1][8] = value;
    else m[SIZE - 15 + v][8] = value;
  }
  for (let h = 0; h < 15; h++) {
    const value = bit(h);
    if (h < 8) m[8][SIZE - h - 1] = value;
    else if (h < 9) m[8][15 - h] = value;
    else m[8][15 - h - 1] = value;
  }
  m[SIZE - 8][8] = true;
  return m;
}

function placeData(m, data, mask) {
  let inc = -1, row = SIZE - 1, bitIndex = 7, byteIndex = 0;
  for (let col = SIZE - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (;;) {
      for (let c = 0; c < 2; c++) {
        if (m[row][col - c] !== null) continue;
        let dark = byteIndex < data.length ? ((data[byteIndex] >>> bitIndex) & 1) === 1 : false;
        if (maskFn[mask](row, col - c)) dark = !dark;
        m[row][col - c] = dark;
        if (--bitIndex === -1) { byteIndex++; bitIndex = 7; }
      }
      row += inc;
      if (row < 0 || row >= SIZE) { row -= inc; inc = -inc; break; }
    }
  }
}

function penalty(m) {
  let lost = 0;
  for (let row = 0; row < SIZE; row++) for (let col = 0; col < SIZE; col++) {
    const dark = m[row][col];
    let same = 0;
    for (let r = -1; r <= 1; r++) {
      if (row + r < 0 || row + r >= SIZE) continue;
      for (let c = -1; c <= 1; c++) {
        if (col + c < 0 || col + c >= SIZE || (r === 0 && c === 0)) continue;
        if (dark === m[row + r][col + c]) same++;
      }
    }
    if (same > 5) lost += 3 + same - 5;
  }
  for (let row = 0; row < SIZE - 1; row++) for (let col = 0; col < SIZE - 1; col++) {
    const n = Number(m[row][col]) + Number(m[row + 1][col]) + Number(m[row][col + 1]) + Number(m[row + 1][col + 1]);
    if (n === 0 || n === 4) lost += 3;
  }
  for (let row = 0; row < SIZE; row++) for (let col = 0; col < SIZE - 6; col++) {
    if (m[row][col] && !m[row][col + 1] && m[row][col + 2] && m[row][col + 3] && m[row][col + 4] && !m[row][col + 5] && m[row][col + 6]) lost += 40;
  }
  for (let col = 0; col < SIZE; col++) for (let row = 0; row < SIZE - 6; row++) {
    if (m[row][col] && !m[row + 1][col] && m[row + 2][col] && m[row + 3][col] && m[row + 4][col] && !m[row + 5][col] && m[row + 6][col]) lost += 40;
  }
  let dark = 0;
  for (const row of m) for (const cell of row) if (cell) dark++;
  lost += (Math.abs((100 * dark) / (SIZE * SIZE) - 50) / 5) * 10;
  return lost;
}

export function qrMatrix(text) {
  const data = codewords(text);
  let best = null, bestLost = 0, bestMask = 0;
  for (let mask = 0; mask < 8; mask++) {
    const m = baseMatrix();
    withFormat(m, mask);
    placeData(m, data, mask);
    const lost = penalty(m);
    if (mask === 0 || lost < bestLost) { best = m; bestLost = lost; bestMask = mask; }
  }
  return { modules: best, size: SIZE, mask: bestMask };
}

export function qrSvg(text, { size = 128, margin = 4, dark = '#161c28', light = '#ffffff' } = {}) {
  const { modules } = qrMatrix(text);
  const n = SIZE + margin * 2;
  let path = '';
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    if (modules[r][c]) path += `M${c + margin} ${r + margin}h1v1h-1z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR code that opens the map"><rect width="${n}" height="${n}" fill="${light}"/><path d="${path}" fill="${dark}"/></svg>`;
}
