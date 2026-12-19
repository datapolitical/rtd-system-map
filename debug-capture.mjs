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
  page.on('console', msg => console.log('BROWSER:', msg.text()));
  page.on('pageerror', err => console.log('PAGE ERROR:', err.message));
  
  // Wait for map to be ready
  await page.goto('http://localhost:8788/?theme=light', { waitUntil: 'domcontentloaded' });
  
  // Check initial state
  console.log('Page loaded, waiting for sheetsMap...');
  await page.waitForFunction(() => window.sheetsReady && Boolean(window.sheetsMap), null, { timeout: 120000 });
  console.log('sheetsMap is ready');
  
  // Check map state
  const mapState = await page.evaluate(() => {
    const m = window.sheetsMap;
    return {
      zoom: m.getZoom(),
      center: m.getCenter(),
      isMoving: m.isMoving(),
      isStyleLoaded: m.isStyleLoaded(),
      areTilesLoaded: m.areTilesLoaded(),
      style: m.getStyle() ? 'loaded' : 'not loaded',
      layers: m.getStyle()?.layers?.length || 0,
      sources: Object.keys(m.getStyle()?.sources || {}),
    };
  });
  console.log('Initial map state:', JSON.stringify(mapState, null, 2));
  
  // Navigate to z14 Union Station
  await page.goto('http://localhost:8788/#14/39.754/-105.000?theme=light');
  
  console.log('Navigated, waiting for map to settle...');
  await page.waitForFunction(() => { 
    const m = window.sheetsMap; 
    return m && !m.isMoving() && m.areTilesLoaded(); 
  }, null, { timeout: 30000 });
  
  await page.waitForTimeout(2000);
  
  // Check map state again
  const mapState2 = await page.evaluate(() => {
    const m = window.sheetsMap;
    const style = m.getStyle();
    const nameLayers = style?.layers?.filter(l => l.id.includes('name')) || [];
    return {
      zoom: m.getZoom(),
      center: m.getCenter(),
      isMoving: m.isMoving(),
      isStyleLoaded: m.isStyleLoaded(),
      areTilesLoaded: m.areTilesLoaded(),
      nameLayers: nameLayers.map(l => ({ id: l.id, filter: l.filter, source: l.source, 'source-layer': l['source-layer'] })),
      allLayers: style?.layers?.map(l => l.id) || [],
    };
  });
  console.log('Map state at z14:', JSON.stringify(mapState2, null, 2));
  
  // Query for station name features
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
  
  // Also query broader area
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
  
  // Take screenshot
  await page.screenshot({ path: 'qa/947-station-names/debug-z14-union-station.png', fullPage: false });
  console.log('Screenshot saved');
  
  await context.close();
  await browser.close();
}

debugCapture().catch(console.error);