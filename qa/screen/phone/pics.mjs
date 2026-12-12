// Pictures for the phone run's notes (small JPEG sheets, under 150 KB each).
//   node qa/screen/phone/pics.mjs flicker FINDINGS.json OUT.jpg --url URL [--n 12] [--seed S]   each pick: the place at the zoom it is shown, gone, shown again
//   node qa/screen/phone/pics.mjs jump SUMMARY.json OUT.jpg --url URL [--n 3]                    the largest hand-overs: the map just below and just above the drawing's start
//   node qa/screen/phone/pics.mjs judge FINDINGS.json OUT.jpg [--kind k] [--n 12] [--seed S]     12 findings of a kind cropped from their views' rider.png
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { closeSession, launch, openPage } from '../capture.mjs';
import { findControls } from '../inpage.mjs';
import { hashSeed, mulberry32, shuffle } from '../grid.mjs';
import { goSoft } from './page.mjs';
import { makeSheet } from '../sheet.mjs';

const flag = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };

async function jpeg(canvas, file, max = 148_000) {
  for (const q of [82, 70, 60, 50, 40, 30]) { const buf = canvas.toBuffer('image/jpeg', q); if (buf.length <= max || q === 30) { await writeFile(file, buf); return buf.length; } }
}
async function shot(page, theme) {
  await page.evaluate(findControls, { hide: true });
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
  const buf = await page.screenshot();
  await page.evaluate(() => { for (const el of document.querySelectorAll('.__scr-hide')) el.classList.remove('__scr-hide'); });
  return loadImage(buf);
}
/** Rows of pictures: each row is a list of {zoom, lat, lon, label}; one image per cell, `w` css px wide on the sheet. */
async function rows(url, theme, rowsOf, file, { w = 150, label = true } = {}) {
  const browser = await launch('chromium', {});
  const s = await openPage(browser, { url, theme, viewport: 'phone-bars' });
  const h = Math.round((w * 654) / 402), cols = Math.max(...rowsOf.map((r) => r.length));
  const cv = createCanvas(cols * (w + 4), rowsOf.length * (h + 14)), cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.font = '10px sans-serif';
  for (const [ri, row] of rowsOf.entries()) for (const [ci, c] of row.entries()) {
    await s.page.evaluate(goSoft, { zoom: c.zoom, lat: c.lat, lon: c.lon, ids: s.zooms.ids, lows: s.zooms.zooms });
    const img = await shot(s.page, theme);
    cx.drawImage(img, ci * (w + 4), ri * (h + 14) + 12, w, h);
    cx.fillStyle = '#000'; if (label) cx.fillText(c.label, ci * (w + 4) + 2, ri * (h + 14) + 10);
  }
  await closeSession(s); await browser.close();
  return jpeg(cv, file);
}

const [, , cmd, src, out] = process.argv;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rand = mulberry32(hashSeed(flag('seed', 'phone-judge')));
  if (cmd === 'flicker') {
    const f = JSON.parse(await readFile(src, 'utf8')).filter((x) => x.kind === 'flicker' && x.theme === 'dark');
    const pick = shuffle(f, rand).slice(0, +flag('n', 12));
    const places = {};
    const rowsOf = [];
    for (const x of pick) {
      const rec = JSON.parse(await readFile(`${x.dir}/record.json`, 'utf8')), st = rec.phone.flicker.steps[0];
      void st;
      const pl = { lat: rec.camera.requested.lat, lon: rec.camera.requested.lon };
      rowsOf.push([x.measure.from, x.goneAt[Math.floor(x.goneAt.length / 2)], x.measure.to].map((z, i) => ({ zoom: z, ...pl, label: `${['shown', 'gone', 'shown'][i]} z${z} ${i === 0 ? x.item : ''}` })));
      places[x.key] = pl;
    }
    console.log(await rows(flag('url'), 'dark', rowsOf, out, { w: 130 }), 'bytes');
  } else if (cmd === 'jump') {
    const s = JSON.parse(await readFile(src, 'utf8')), top = s.jumps.filter((j) => j.theme === 'dark').slice(0, +flag('n', 3));
    const places = {};
    const rowsOf = top.map((j) => [{ ...j.from, label: `d${j.from.drawing} z${j.from.zoom} clutter ${j.from.clutter}` }, { ...j.to, label: `d${j.to.drawing} z${j.to.zoom} clutter ${j.to.clutter}` }]);
    void places;
    console.log(await rows(flag('url'), 'dark', rowsOf, out, { w: 190 }), 'bytes');
  } else if (cmd === 'judge') {
    const all = JSON.parse(await readFile(src, 'utf8')).filter((x) => (!flag('kind') || x.kind === flag('kind')) && x.dir);
    const pick = shuffle(all, rand).slice(0, +flag('n', 12));
    const recs = new Map();
    for (const x of pick) recs.set(x, { ...JSON.parse(await readFile(`${x.dir}/record.json`, 'utf8')), dir: x.dir });
    await makeSheet(pick, (f) => recs.get(f), out, { maxBytes: 148_000 });
    console.log('judge sheet', out, pick.map((x) => x.target).join(' | '));
  }
}
