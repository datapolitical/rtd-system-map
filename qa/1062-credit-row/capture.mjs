// Captures for #1062: the lower-right placement assertion in qa/theme.mjs at 393x760.
// The check reads the boxes of #theme-toggle, #steps and #credit; each capture draws
// those boxes and records them, and fails if no transit is drawn.
// Run against a local dev server (or --base URL), with the built data in place
// (scripts/job-prepare.sh):
//   node qa/1062-credit-row/capture.mjs --out qa/1062-credit-row/after
// before/ is the same capture on main HEAD (7b559667), with prepare-page's tile-stamp
// fix applied so this checkout's tiles draw; after/ is this branch.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const base = (opt('--base') ?? process.env.RTD_SITE_URL ?? `http://127.0.0.1:${process.env.PORT ?? 8788}/`).replace(/\/?$/, '/');
const out = path.resolve(opt('--out') ?? 'qa/1062-credit-row/after');
const THEMES = ['light', 'dark'];
const BOXES = [
  { sel: '#steps', name: 'steps', color: '#1a73e8' },
  { sel: '#theme-toggle', name: 'theme button', color: '#d93025' },
  { sel: '#credit', name: 'credit', color: '#188038' },
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const manifest = [];
for (const theme of THEMES) {
  const context = await browser.newContext({ viewport: { width: 393, height: 760 }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.sheetsAll && window.sheetsMap.loaded() && !window.sheetsMap.isMoving(), null, { timeout: 120_000 });
  const facts = await page.evaluate((boxes) => {
    const m = window.sheetsMap;
    const counts = {};
    for (const l of m.getStyle().layers) {
      const base = l.id.replace(/-\d+(\.\d+)?$/, '');
      if (!/^(rail|bus|station|letter|name)/.test(base)) continue;
      let n = 0;
      try { n = m.queryRenderedFeatures({ layers: [l.id] }).length; } catch { n = -1; }
      counts[base] = (counts[base] ?? 0) + Math.max(0, n);
    }
    const box = (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
    return { camera: { zoom: m.getZoom(), center: m.getCenter().toArray() }, counts, boxes: Object.fromEntries(boxes.map(({ sel, name }) => [name, box(sel)])) };
  }, BOXES);
  const transit = Object.entries(facts.counts).filter(([k]) => /^(rail|bus|station|letter|name)/.test(k)).reduce((n, [, v]) => n + v, 0);
  if (!(transit > 0)) throw new Error(`${theme}: no transit drawn (${JSON.stringify(facts.counts)}) errors=${JSON.stringify(errors)}`);
  const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const button = facts.boxes['theme button'], steps = facts.boxes.steps, credit = facts.boxes.credit;
  const assertion = {
    buttonSize: button.width >= 44 && button.height >= 44,
    buttonOnScreen: button.right <= 393 && button.bottom <= 760,
    buttonLowerRight: button.left > 393 / 2 && button.top > 760 / 2,
    clearOfSteps: !overlap(button, steps),
    clearOfCredit: !overlap(button, credit),
  };
  const file = `393x760-${theme}.png`;
  await page.screenshot({ path: path.join(out, file), scale: 'css' });
  await page.evaluate((boxes) => {
    for (const { sel, name, color } of boxes) {
      const r = document.querySelector(sel).getBoundingClientRect();
      const tag = document.createElement('div');
      tag.dataset.box = name;
      tag.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border:1px solid ${color};box-sizing:border-box;pointer-events:none;z-index:9999`;
      const label = document.createElement('span');
      label.textContent = `${name} ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`;
      label.style.cssText = `position:absolute;left:0;bottom:100%;margin-bottom:2px;padding:1px 3px;border-radius:3px;background:${color};color:#fff;font:10px/1.3 system-ui,sans-serif;white-space:nowrap`;
      if (r.right > 340) { label.style.left = 'auto'; label.style.right = '0'; }
      tag.append(label);
      document.body.append(tag);
    }
  }, BOXES);
  const boxesFile = `393x760-${theme}-boxes.png`;
  await page.screenshot({ path: path.join(out, boxesFile), clip: { x: 0, y: 640, width: 393, height: 120 } });
  manifest.push({ theme, url: base, ...facts, transit, errors, assertion, pass: Object.values(assertion).every(Boolean), files: [file, boxesFile] });
  console.log(`${theme}: transit=${transit} pass=${Object.values(assertion).every(Boolean)} ${JSON.stringify(assertion)}`);
  await context.close();
}
await browser.close();
await writeFile(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
