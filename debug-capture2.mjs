import { chromium } from '@playwright/test';
import path from 'path';

async function debugCapture() {
  const browser = await chromium.launch({ 
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] 
  });

  const viewport = { width: 390, height: 844 };
  const context = await browser.newContext({ 
    viewport, 
    deviceScaleFactor: 3,
    colorScheme: 'light', 
    serviceWorkers: 'block' 
  });
  const page = await context.newPage();
  
  // Listen for console messages
  page.on('console', msg => {
    if (msg.type() === 'error') {
      console.log('BROWSER ERROR:', msg.text());
    }
  });
  page.on('pageerror', err => console.log('PAGE ERROR:', err.message));
  
  // Wait for map to be ready
  await page.goto('http://localhost:8788/?theme=light', { waitUntil: 'domcontentloaded' });
  
  console.log('Page loaded, waiting for sheetsMap...');
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120000 });
  console.log('sheetsMap is ready');
  
  // Navigate to z14 Union Station
  await page.goto('http://localhost:8788/#14/39.754/-105.000?theme=light');
  
  console.log('Navigated, waiting for map to settle...');
  // Wait longer and check tile loading
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(1000);
    const state = await page.evaluate(() => {
      const m = window.sheetsMap;
      return {
        zoom: m.getZoom(),
        isMoving: m.isMoving(),
        isStyleLoaded: m.isStyleLoaded(),
        areTilesLoaded: m.areTilesLoaded(),
        loadingTiles: m._loadingTiles || 'unknown',
      };
    });
    console.log(`  T+${i+1}s:`, JSON.stringify(state));
    if (state.areTilesLoaded && state.isStyleLoaded && !state.isMoving) break;
  }
  
  // Check tile source status
  const tileStatus = await page.evaluate(() => {
    const m = window.sheetsMap;
    const style = m.getStyle();
    const sheet3 = style.sources['sheet-3'];
    return {
      sheet3: sheet3,
      tiles: sheet3 ? m.getSource('sheet-3')?.tiles : null,
    };
  });
  console.log('Tile source status:', JSON.stringify(tileStatus, null, 2));
  
  // Check if tiles are being requested
  const networkLogs = [];
  page.on('request', req => {
    if (req.url().includes('.pbf') || req.url().includes('tile')) {
      networkLogs.push({ url: req.url(), method: req.method() });
    }
  });
  page.on('response', res => {
    if (res.url().includes('.pbf') || res.url().includes('tile')) {
      networkLogs.push({ url: res.url(), status: res.status() });
    }
  });
  
  // Trigger a small pan to force tile load
  await page.evaluate(() => {
    const m = window.sheetsMap;
    m.panBy([10, 10]);
  });
  await page.waitForTimeout(2000);
  
  console.log('Network tile requests:', networkLogs.length);
  for (const log of networkLogs.slice(0, 20)) {
    console.log('  ', log);
  }
  
  // Query for station name features again
  const features = await page.evaluate(() => {
    const m = window.sheetsMap;
    // Query at center of screen
    const center = m.getCenter();
    const point = m.project(center);
    const features = m.queryRenderedFeatures(point, { layers: ['name-3'] });
    return features.map(f => ({
      id: f.properties?.id,
      text: f.properties?.text,
      kind: f.properties?.kind,
      shape: f.properties?.shape,
      anchor: f.properties?.anchor,
      minor: f.properties?.minor,
    }));
  });
  console.log('Name features at center:', JSON.stringify(features, null, 2));
  
  // Also query broader area for name-3
  const allFeatures = await page.evaluate(() => {
    const m = window.sheetsMap;
    const features = m.queryRenderedFeatures({ layers: ['name-3'] });
    return features.map(f => ({
      id: f.properties?.id,
      text: f.properties?.text,
      kind: f.properties?.kind,
      shape: f.properties?.shape,
    }));
  });
  console.log('All name-3 features:', JSON.stringify(allFeatures, null, 2));
  
  // Check what features ARE in sheet-3 source
  const sheet3Features = await page.evaluate(() => {
    const m = window.sheetsMap;
    const features = m.querySourceFeatures('sheet-3', { sourceLayer: '_geojsonTileLayer', filter: ['==', ['get', 'kind'], 'station'] });
    return features.map(f => ({
      id: f.properties?.id,
      text: f.properties?.text,
      kind: f.properties?.kind,
      shape: f.properties?.shape,
      anchor: f.properties?.anchor,
      minor: f.properties?.minor,
    }));
  });
  console.log('sheet-3 source features (station):', JSON.stringify(sheet3Features.slice(0, 20), null, 2));
  
  // Take screenshot
  await page.screenshot({ path: 'qa/947-station-names/debug2-z14-union-station.png', fullPage: false });
  console.log('Screenshot saved');
  
  await context.close();
  await browser.close();
}

debugCapture().catch(console.error);