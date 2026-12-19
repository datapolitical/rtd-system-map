import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'path';

const OUTPUT_DIR = 'qa/947-station-names';

async function captureViews() {
  await mkdir(OUTPUT_DIR, { recursive: true });

  const browser = await chromium.launch({ 
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] 
  });

  const viewport = { width: 390, height: 844 };
  const themes = ['light', 'dark'];

  // Test cases from issue #947
  const testCases = [
    { name: 'z14-union-station-hub', zoom: 14, center: [-105.000, 39.754], description: 'z14 Union Station hub (Union Station, Auraria West, Empower Field, Ball Arena)' },
    { name: 'z12-ball-arena', zoom: 12, center: [-105.007, 39.752], description: 'z12 Ball Arena / Elitch Gardens' },
    { name: 'z14-empower-field', zoom: 14, center: [-105.015, 39.747], description: 'z14 Empower Field at Mile High' },
    { name: 'z14-sky-ridge', zoom: 14, center: [-104.925, 39.535], description: 'z14 Sky Ridge' },
    { name: 'z16-belleview', zoom: 16, center: [-104.980, 39.598], description: 'z16 Belleview with red T chip' },
    { name: 'z10-union-station', zoom: 10, center: [-105.000, 39.754], description: 'z10 Union Station' },
    { name: 'z16-union-station', zoom: 16, center: [-105.000, 39.754], description: 'z16 Union Station' },
  ];

  for (const theme of themes) {
    const context = await browser.newContext({ 
      viewport, 
      deviceScaleFactor: 3, // iPhone-like DPR
      colorScheme: theme, 
      serviceWorkers: 'block' 
    });
    const page = await context.newPage();
    
    // Wait for map to be ready - first load
    await page.goto(`http://localhost:8788/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
    
    // Wait for sheetsMap to be available and map to be ready
    await page.waitForFunction(() => {
      return window.sheetsReady && window.sheetsMap && 
             !window.sheetsMap.isMoving() && 
             window.sheetsMap.isStyleLoaded() && 
             window.sheetsMap.areTilesLoaded();
    }, null, { timeout: 120000 });
    
    await page.waitForFunction(() => !document.querySelector('#poster'), null, { timeout: 120000 });

    for (const tc of testCases) {
      const url = `http://localhost:8788/#${tc.zoom}/${tc.center[1]}/${tc.center[0]}?theme=${theme}`;
      await page.goto(url);
      
      // Wait for map to settle
      await page.waitForFunction(() => { 
        const m = window.sheetsMap; 
        return m && !m.isMoving() && m.areTilesLoaded(); 
      }, null, { timeout: 30000 });
      
      // Extra wait for render
      await page.waitForTimeout(1500);
      
      const filename = `${theme}-${tc.name}.png`;
      await page.screenshot({ path: path.join(OUTPUT_DIR, filename), fullPage: false });
      
      console.log(`Captured: ${filename} - ${tc.description}`);
    }
    
    await context.close();
  }

  await browser.close();
  console.log('All captures complete!');
}

captureViews().catch(console.error);