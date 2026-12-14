// #546 proof: a long Live alert popup at 390x844, light and dark, with keyboard
// focus on its scroll box. Real RTD alerts: Live is turned on against the local
// relay (npm run dev beside npm run dev:live), the drawn alert mark with the
// longest RTD text is tapped, then Tab moves focus onto the popup's scroll box
// and ArrowDown scrolls it. If the drawn marks' texts are all short, the popup
// is instead built by the page's own alertPopupContent with the longest current
// RTD alert text fetched from RTD's Alerts.pb, and the log says so.
//
//   node qa/546-alert-scroll/capture.mjs [site]     (default http://127.0.0.1:8794)
//
// Writes alert-popup-light.png / alert-popup-dark.png beside this script and
// prints a JSON summary per theme; exits 1 if focus, ring or scrolling fail.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { decodeFeed } from '../../live/src/gtfsrt.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const site = (process.argv[2] ?? process.env.CHECK_URL ?? 'http://127.0.0.1:8794').replace(/\/$/, '');
const failures = [];
const check = (ok, what) => { if (!ok) failures.push(what); console.log(`${ok ? 'ok' : 'FAIL'}  ${what}`); return ok; };

async function realLongestAlert() {
  const res = await fetch('https://open-data.rtd-denver.com/files/gtfs-rt/rtd/Alerts.pb');
  const feed = decodeFeed(new Uint8Array(await res.arrayBuffer()));
  const alerts = (feed.entities || []).map((e) => e.alert).filter(Boolean)
    .map((a) => ({ header: a.header || '', description: a.description || '', url: a.url || '' }))
    .sort((x, y) => y.description.length - x.description.length);
  return alerts[0] ?? null;
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    colorScheme: theme, hasTouch: true, isMobile: true,
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`[${theme}] PAGEERROR`, e.message.slice(0, 160)));
  await page.goto(`${site}/?theme=${theme}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.sheetsReady, null, { timeout: 90000 });
  await page.click('#live-button');
  let feats = 0;
  for (let i = 0; i < 12 && !feats; i++) {
    await page.waitForTimeout(5000);
    const state = await page.evaluate(() => {
      const s = window.sheetsMap?.getSource('live-alerts');
      const d = s?._data?.features ? s._data : s?.serialize?.()?.data;
      return { on: window.sheetsLive?.on ?? null, feats: d?.features?.length ?? 0,
        status: document.querySelector('#live-status')?.textContent ?? '' };
    }).catch((e) => ({ err: String(e).slice(0, 120) }));
    console.log(`[${theme}] live poll ${i}:`, JSON.stringify(state));
    feats = state.feats ?? 0;
  }
  check(feats > 0, `${theme}: alert features arrived from the relay`);
  // The drawn alert whose RTD text is longest, and where its mark sits.
  const pick = await page.evaluate(() => {
    const s = window.sheetsMap.getSource('live-alerts');
    const d = s?._data?.features ? s._data : s?.serialize?.()?.data;
    const feats = (d?.features ?? [])
      .filter((f) => f.geometry?.type === 'Point' && f.geometry.coordinates.length === 2);
    feats.sort((a, b) => (b.properties.description || '').length - (a.properties.description || '').length);
    const f = feats[0];
    return f ? { coords: f.geometry.coordinates, header: f.properties.header || f.properties.name || '',
      descLen: (f.properties.description || '').length, kind: f.properties.kind || '' } : null;
  });
  check(!!pick, `${theme}: a drawn alert mark exists`);
  if (!pick) { failures.push(`${theme}: no pick`); await context.close(); continue; }
  console.log(`[${theme}] drawn mark: kind=${pick.kind} descLen=${pick.descLen} header=${JSON.stringify(pick.header.slice(0, 80))}`);
  let how = 'mouse tap on the mark';
  await page.evaluate((c) => { window.sheetsMap.jumpTo({ center: c, zoom: 13 }); }, pick.coords);
  await page.waitForTimeout(1200);
  const point = await page.evaluate((c) => {
    const p = window.sheetsMap.project(c);
    return { x: p.x, y: p.y };
  }, pick.coords);
  await page.mouse.click(point.x, point.y);
  const opened = await page.waitForSelector('.live-alert-popup p', { timeout: 8000 }).then(() => true).catch(() => false);
  if (!opened) {
    how = 'sheetsLive.alertTap at the mark (mouse tap missed)';
    await page.evaluate((pt) => window.sheetsLive.alertTap({ point: pt }), point);
    await page.waitForSelector('.live-alert-popup p', { timeout: 8000 });
  }
  await page.waitForTimeout(600);
  const popup = await page.evaluate(() => {
    const p = document.querySelector('.live-alert-popup p');
    const t = document.querySelector('.live-alert-popup b');
    return p ? { tabIndex: p.tabIndex, role: p.getAttribute('role'), label: p.getAttribute('aria-label'),
      scrollH: p.scrollHeight, clientH: p.clientHeight, title: t?.textContent, textLen: p.textContent.length } : null;
  });
  console.log(`[${theme}] popup via ${how}:`, JSON.stringify(popup));
  check(popup?.tabIndex === 0, `${theme}: scroll box has tabindex 0`);
  check(popup?.role === 'region' && popup?.label === 'Alert details', `${theme}: scroll box is a named region`);
  check(popup && popup.scrollH > popup.clientH, `${theme}: the real alert text overflows the box (scrolls)`);
  if (popup && popup.scrollH <= popup.clientH) {
    // No drawn alert is long at this moment: rebuild the popup with the longest
    // current RTD alert through the page's own builder, and say so.
    const real = await realLongestAlert();
    console.log(`[${theme}] FALLBACK injected longest RTD alert (${real.description.length} chars): ${real.header}`);
    await page.evaluate(async (a) => {
      const { alertPopupContent } = await import('/js/live.js');
      const ml = await import('/vendor/maplibre-gl.mjs');
      const el = alertPopupContent({ header: a.header, description: a.description, url: a.url });
      document.querySelector('.maplibregl-popup')?.remove();
      new ml.Popup({ className: 'live-alert-box', anchor: 'bottom', closeOnClick: true, maxWidth: '342px', offset: 18 })
        .setLngLat(window.sheetsMap.getCenter()).setDOMContent(el).addTo(window.sheetsMap);
    }, real);
    how = 'INJECTED longest RTD alert via alertPopupContent';
    await page.waitForTimeout(500);
  }
  // Keyboard only from here: focus the canvas, Tab until the scroll box holds focus.
  await page.evaluate(() => document.querySelector('canvas.maplibregl-canvas')?.focus());
  let focused = false;
  for (let i = 0; i < 16 && !focused; i++) {
    await page.keyboard.press('Tab');
    focused = await page.evaluate(() => document.activeElement === document.querySelector('.live-alert-popup p'));
  }
  check(focused, `${theme}: Tab reaches the scroll box (${how})`);
  const ring = await page.evaluate(() => {
    const p = document.querySelector('.live-alert-popup p');
    const cs = getComputedStyle(p);
    return { style: cs.outlineStyle, width: cs.outlineWidth, color: cs.outlineColor, scrollTop: p.scrollTop };
  });
  console.log(`[${theme}] focus ring:`, JSON.stringify(ring));
  check(ring.style === 'solid' && ring.width === '2px', `${theme}: visible focus ring on the scroll box`);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(250);
  const after = await page.evaluate(() => document.querySelector('.live-alert-popup p')?.scrollTop ?? -1);
  console.log(`[${theme}] scrollTop after ArrowDown x4: ${ring.scrollTop} -> ${after}`);
  check(after > ring.scrollTop, `${theme}: ArrowDown scrolls the focused box`);
  const held = await page.evaluate(() => document.activeElement === document.querySelector('.live-alert-popup p'));
  check(held, `${theme}: focus stayed on the scroll box while scrolling`);
  const shot = path.join(here, `alert-popup-${theme}.png`);
  await page.screenshot({ path: shot });
  console.log(`[${theme}] wrote ${shot}`);
  await context.close();
}
await browser.close();
if (failures.length) { console.error('FAILURES:', failures); process.exit(1); }
console.log('all checks passed');
