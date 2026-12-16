// Union Station z14/z15, light+dark. Usage: capture.mjs <server-url> <outdir>
import { mkdir } from 'node:fs/promises';
import { launch, openPage } from '../screen/capture.mjs';
import { goTo } from '../screen/inpage.mjs';

const [url, out] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const browser = await launch('chromium');
for (const theme of ['light', 'dark']) {
  const { context, page } = await openPage(browser, { url, theme, viewport: 'phone' });
  for (const zoom of [14, 15]) {
    const where = await page.evaluate(goTo, { zoom, lat: 39.7527, lon: -105.0003 });
    console.log(theme, zoom, where);
    await page.waitForTimeout(600);
    const file = `${out}/union-z${zoom}-${theme}.png`;
    await page.screenshot({ path: file });
    console.log(file);
  }
  await context.close();
}
await browser.close();
