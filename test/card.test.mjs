// The printable card's QR (#188): one URL, version 3-M, dark on a white quiet zone.
// Its matrix is pinned so a change to the encoder cannot quietly stop the card opening the map.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { qrMatrix, qrSvg } from '../scripts/lib/qrcode.mjs';

const url = 'https://map.chrisfnicholson.com/';
const hash = ({ modules }) => createHash('sha256').update(modules.map((row) => row.map((v) => (v ? '1' : '0')).join('')).join('\n')).digest('hex');

test('the card QR is a 29-module version 3-M code', () => {
  const qr = qrMatrix(url);
  assert.equal(qr.size, 29);
  assert.equal(qr.modules.length, 29);
  assert.equal(qr.modules[0].length, 29);
  assert.equal(hash(qr), '6f1a3eabed1c4940e979851a842aa6967bda053eebbab9a4046872ccaa7c2f84');
});

test('the card QR has its three finder patterns and quiet zone', () => {
  const { modules, size } = qrMatrix(url);
  const finder = (top, left) => {
    for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
      const edge = r === 0 || r === 6 || c === 0 || c === 6;
      const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      assert.equal(modules[top + r][left + c], edge || core, `finder ${top},${left} at ${r},${c}`);
    }
  };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  const svg = qrSvg(url);
  assert.match(svg, /viewBox="0 0 37 37"/);
  assert.match(svg, /aria-label="QR code that opens the map"/);
  assert.match(svg, /d="M4 4h1v1h-1z/);
  assert.ok(!svg.includes('M0 '));
});

test('the card QR refuses text that does not fit version 3-M', () => {
  assert.throws(() => qrMatrix('x'.repeat(43)), /do not fit/);
});
