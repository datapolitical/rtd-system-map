// Re-capture the two phone-screenshot cameras at the 402x874 phone viewport, the
// viewport of the 2026-12-15 close-evidence captures (qa/ui01-capture/info.json),
// so before and now are compared at the same camera, theme and screen size.
// Uses the screen suite's own capture path: goTo settles (camera, layers drawn,
// style/tiles loaded, idle), and captureView asserts rendered transit features > 0
// (qa/lib/transit-guard.mjs) before it saves rider.png.
// usage: node qa/resurfaced-1218/recapture.mjs
import { launch, openPage, closeSession, captureView } from '../screen/capture.mjs';
import { measureView } from '../screen/measure.mjs';
import { NIGHTLY } from '../screen/nightly-config.mjs';

const url = (process.env.RTD_SITE_URL ?? NIGHTLY.site).replace(/\/$/, '');
const out = new URL('./captures/', import.meta.url).pathname;
const views = [
  { id: 'shot-1-phone-dark', theme: 'dark', viewport: 'phone', camera: { zoom: 12.8489, lat: 39.75623, lon: -104.99858 } },
  { id: 'shot-5-phone-dark', theme: 'dark', viewport: 'phone', camera: { zoom: 10.842, lat: 39.74369, lon: -104.98468 } },
  // The settled zoom inside drawing 2 (12 + 0.5, where the next edge's fade starts): the same two
  // cameras away from the band-edge crossfade, to tell a fade-window copy from a settled fault.
  { id: 'shot-1-z12.5-phone-dark', theme: 'dark', viewport: 'phone', camera: { zoom: 12.5, lat: 39.75623, lon: -104.99858 } },
  { id: 'shot-5-z12.5-phone-dark', theme: 'dark', viewport: 'phone', camera: { zoom: 12.5, lat: 39.74369, lon: -104.98468 } },
];

const browser = await launch('chromium', { software: true });
try {
  for (const theme of [...new Set(views.map((v) => v.theme))]) {
    const list = views.filter((v) => v.theme === theme);
    const session = await openPage(browser, { url, theme, viewport: list[0].viewport });
    try {
      for (const view of list) {
        const cap = await captureView(session, view, `${out}${view.id}`);
        const rec = await measureView(`${out}${view.id}`, { keep: false });
        console.log(`${view.id}: ${rec.summary.labels} labels at ${view.camera.zoom}/${view.camera.lat}/${view.camera.lon}, ${cap.seconds}s`);
      }
    } finally { await closeSession(session); }
  }
} finally { await browser.close(); }
