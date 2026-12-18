import { chromium } from 'playwright';
import fs from 'fs';

const BASE_URL = 'http://localhost:8788';
const OUTPUT_DIR = '/Users/myagent/mac-jobs.noindex/1773/wt/qa/badge-contrast';

const LOCATIONS = [
  { name: 'before-badge-B-water-light', theme: 'light', coords: [-105.0, 39.75], zoom: 12 },
  { name: 'before-badge-R-water-light', theme: 'light', coords: [-104.9, 39.7], zoom: 12 },
  { name: 'before-badge-B-hall-light', theme: 'light', coords: [-104.98, 39.74], zoom: 14 },
  { name: 'before-badge-T-hall-dark', theme: 'dark', coords: [-104.98, 39.74], zoom: 14 },
  { name: 'before-badge-B-hall-dark', theme: 'dark', coords: [-104.98, 39.74], zoom: 14 },
];

async function capture() {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
  });
  
  for (const loc of LOCATIONS) {
    const page = await context.newPage();
    
    await page.addInitScript((theme) => {
      localStorage.setItem('theme', theme);
    }, loc.theme);
    
    const url = `${BASE_URL}/?lat=${loc.coords[1]}&lon=${loc.coords[0]}&zoom=${loc.zoom}`;
    console.log(`Capturing ${loc.name} at ${url}`);
    
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(2000);
    
    const screenshotPath = `${OUTPUT_DIR}/${loc.name}.png`;
    await page.screenshot({ path: screenshotPath });
    console.log(`Saved ${screenshotPath}`);
    
    await page.close();
  }
  
  await browser.close();
}

capture().catch(console.error);