import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareStamp, stampMismatch, stripStamp, stampedFiles } from '../scripts/lib/page-stamp.mjs';

const archives = [{ file: 'ground-overview-aaa.pmtiles' }, { file: 'sheet-1-overview-bbb.pmtiles' }];
const tag = (attrs) => `<div id="poster" data-view="10/39/-105" ${attrs}></div>`;
const stamp = (files) => `data-archives="${JSON.stringify(files.map((file) => ({ file }))).replaceAll('"', '&quot;')}"`;
const ranges = (file) => `data-ranges="${JSON.stringify({ '/tiles/sheet-1/10/1/1.pbf': [file, 1, 2, 0] }).replaceAll('"', '&quot;')}"`;

test('a fresh build stamp passes: every stamped archive is on disk', () => {
  const html = tag(`${stamp(archives.map((a) => a.file))} ${ranges('sheet-1-overview-bbb.pmtiles')} data-early="{}"`);
  assert.equal(stampMismatch(html, archives), null);
  assert.deepEqual(prepareStamp(html, archives), { html, stale: false, reason: null });
});

test('a stale stamp fails loudly in fail mode and is stripped in strip mode', () => {
  const html = tag(`${stamp(['ground-overview-old.pmtiles', 'sheet-1-overview-old.pmtiles'])} ${ranges('sheet-1-overview-old.pmtiles')}`);
  const reason = stampMismatch(html, archives);
  assert.match(reason, /not on disk: ground-overview-old\.pmtiles/);
  assert.match(reason, /not stamped: ground-overview-aaa\.pmtiles/);
  assert.throws(() => prepareStamp(html, archives, { mode: 'fail' }), /stale tile stamp/);
  const out = prepareStamp(html, archives);
  assert.equal(out.stale, true);
  assert.match(out.html, /data-view="10\/39\/-105"/);
  for (const attr of ['data-archives', 'data-ranges']) assert.ok(!out.html.includes(attr), `${attr} removed`);
});

test('data-ranges alone can name a missing archive', () => {
  const html = tag(`${stamp(archives.map((a) => a.file))} ${ranges('sheet-1-overview-gone.pmtiles')}`);
  assert.match(stampMismatch(html, archives), /not on disk: sheet-1-overview-gone\.pmtiles/);
});

test('no stamp means the page reads archives.json itself: nothing to check or strip', () => {
  const html = tag('data-view="10/39/-105"');
  assert.equal(stampedFiles(html), null);
  assert.equal(stampMismatch(html, archives), null);
  assert.equal(stripStamp(html), html);
});

test('stripStamp leaves every other poster attribute', () => {
  const html = tag(`${stamp(['old.pmtiles'])} data-view="12/39.7/-105" data-drawing="abc" data-early="{}"`);
  const out = stripStamp(html);
  assert.match(out, /data-view="12\/39\.7\/-105"/);
  assert.match(out, /data-drawing="abc"/);
  assert.ok(!/data-archives|data-ranges|data-early/.test(out));
});
