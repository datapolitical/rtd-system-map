// #860 Mac matrix follow-up: is a handover's missing lettering a short settle or a
// persistent up/down difference? Open one page, go up to 13, come down to 12.5,
// shoot at once (A), again after 3 s (B), then approach 12.5 from below and shoot (C).
// If B matches C the matrix simply shot too early; if B still matches A the page
// keeps the wrong lettering after a handover.
import { chromium, webkit } from '@playwright/test';
import sharp from 'sharp';
import { openPage, goTo, serve } from './capture.mjs';
import { assertTransitRendered } from '../lib/transit-guard.mjs';

const engine = process.argv[2] === 'webkit' ? 'webkit' : 'chromium';
const port = Number(process.env.PORT || 8788);
const UNION = { lat: 39.7536, lon: -105.00067 };
const { child, url } = await serve(new URL('../../public/', import.meta.url).pathname, port);
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const out = {};
try {
  const s = await openPage(browser, { url, theme: 'dark', viewport: 'phone' });
  const shoot = async () => {
    const n = await assertTransitRendered(s.page, { label: `probe ${engine}` });
    return { buf: await s.page.screenshot(), transit: n };
  };
  const diff = async (a, b) => {
    const [A, B] = await Promise.all([a, b].map((buf) => sharp(buf).raw().toBuffer({ resolveWithObject: true })));
    let n = 0;
    for (let i = 0; i < A.data.length; i += A.info.channels) if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 24) n++;
    return +(n / (A.info.width * A.info.height)).toFixed(5);
  };
  await goTo(s.page, { ...UNION, zoom: 13 });
  await goTo(s.page, { ...UNION, zoom: 12.5 });
  const A = await shoot();
  await s.page.waitForTimeout(3000);
  const B = await shoot();
  await goTo(s.page, { ...UNION, zoom: 12 });
  await goTo(s.page, { ...UNION, zoom: 12.5 });
  const C = await shoot();
  Object.assign(out, { engine, zoom: 12.5, theme: 'dark', viewport: 'phone', transit: [A.transit, B.transit, C.transit], diff_A_B: await diff(A.buf, B.buf), diff_B_C: await diff(B.buf, C.buf), errors: s.errors });
  await s.context.close();
} finally {
  await browser.close(); child.kill();
}
console.log(JSON.stringify(out, null, 1));
