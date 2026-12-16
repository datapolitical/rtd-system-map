// Audit F5: width steps at sheet boundaries / tier pinches.
// Pecos Junction (B/G rail bend) and Federal Blvd (bus class steps), light+dark.
// Usage: node qa/audit-f5/capture.mjs [label] [base]
import { launch, openPage } from '../screen/capture.mjs';
import { goTo, repaint } from '../screen/inpage.mjs';
import { mkdirSync } from 'node:fs';

const [label = 'main', base = 'http://127.0.0.1:8788'] = process.argv.slice(2);
const out = `qa/audit-f5/${label}`;
mkdirSync(out, { recursive: true });

// [zoom, lat, lon] framed on the place the finding names.
const views = {
  pecosBend: [15, 39.805136, -105.005037], // B/G pack joins the curve at Pecos Junction
  pecosWide: [13.5, 39.8051, -105.005],
  federalMid: [14.5, 39.72, -105.025], // 30/31 shared corridor, steady class
  federalStep: [14, 39.829, -105.03], // 31 alone: c10 -> c30 -> c60 going north
  federalColfax: [15, 39.7404, -105.0252], // station junction on Federal
};

const b = await launch('chromium');
for (const theme of ['light', 'dark']) {
  const s = await openPage(b, { url: base, theme, viewport: 'phone' });
  for (const [k, [z, la, lo]] of Object.entries(views)) {
    await s.page.evaluate(goTo, { zoom: z, lat: la, lon: lo, expectId: null });
    await s.page.evaluate(repaint);
    const buf = await s.page.screenshot({ path: `${out}/${k}-${theme}-${label}.png` });
    console.log(theme, k, 'bytes', buf.length, 'errors', s.errors.slice(0, 2).join('|'));
  }
  await s.context.close();
}
await b.close();
