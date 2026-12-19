import { test, expect } from '@playwright/test';
import { promises as fs } from 'fs';
import path from 'path';

const OUTPUT_DIR = 'qa/947-station-names';

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

test.describe('Issue 947 - Station names missing at specific zooms', () => {
  test.beforeAll(async () => {
    await ensureDir(OUTPUT_DIR);
  });

  const viewports = [
    { width: 390, height: 844, name: 'phone' }
  ];

  const themes = ['light', 'dark'];

  // Test cases from issue #947
  const testCases = [
    // z14 Union Station view - Union Station, Auraria West, Empower Field, Ball Arena all unlabeled
    { name: 'z14-union-station-hub', zoom: 14, center: [-105.000, 39.754], description: 'z14 Union Station hub (Union Station, Auraria West, Empower Field, Ball Arena)' },
    // z12 Ball Arena
    { name: 'z12-ball-arena', zoom: 12, center: [-105.007, 39.752], description: 'z12 Ball Arena / Elitch Gardens' },
    // z14 Empower Field
    { name: 'z14-empower-field', zoom: 14, center: [-105.015, 39.747], description: 'z14 Empower Field at Mile High' },
    // z14 Sky Ridge light only
    { name: 'z14-sky-ridge', zoom: 14, center: [-104.925, 39.535], description: 'z14 Sky Ridge' },
    // z16 Belleview with red T chip
    { name: 'z16-belleview', zoom: 16, center: [-104.980, 39.598], description: 'z16 Belleview with red T chip' },
    // Also test z10 and z16 for Union Station as comparison
    { name: 'z10-union-station', zoom: 10, center: [-105.000, 39.754], description: 'z10 Union Station' },
    { name: 'z16-union-station', zoom: 16, center: [-105.000, 39.754], description: 'z16 Union Station' },
  ];

  for (const viewport of viewports) {
    for (const theme of themes) {
      for (const tc of testCases) {
        test(`${theme} ${viewport.name} ${tc.name}`, async ({ page }) => {
          const url = `http://localhost:8788/#${tc.zoom}/${tc.center[1]}/${tc.center[0]}?theme=${theme}`;
          await page.goto(url);
          
          // Wait for map to load and settle
          await page.waitForTimeout(2000);
          
          // Take screenshot
          const filename = `${theme}-${viewport.name}-${tc.name}.png`;
          await page.screenshot({ path: path.join(OUTPUT_DIR, filename), fullPage: false });
          
          console.log(`Captured: ${filename} - ${tc.description}`);
        });
      }
    }
  }
});