import { readFile } from 'node:fs/promises';
import { PNG } from 'pngjs';

async function analyzeImage(filename) {
  const buffer = await readFile(filename);
  const png = PNG.sync.read(buffer);
  const { width, height, data } = png;
  
  console.log(`\n=== ${filename} ===`);
  console.log(`Size: ${width}x${height}`);
  
  // The viewport is 390x844 at 3x DPR = 1170x2532
  // Map center is at roughly 390/2 * 3 = 585, 844/2 * 3 = 1266
  const centerX = Math.floor(width / 2);
  const centerY = Math.floor(height / 2);
  
  // Check specific regions for text
  // For station names, they're typically rendered as dark text on light (light theme) 
  // or light text on dark (dark theme)
  const isDarkTheme = filename.includes('dark-');
  
  // Sample a grid of points around center to detect text regions
  const regions = [
    { name: 'center', x: centerX, y: centerY, r: 100 },
    { name: 'north', x: centerX, y: centerY - 300, r: 100 },
    { name: 'south', x: centerX, y: centerY + 300, r: 100 },
    { name: 'west', x: centerX - 200, y: centerY, r: 100 },
    { name: 'east', x: centerX + 200, y: centerY, r: 100 },
  ];
  
  for (const region of regions) {
    let darkPixels = 0;
    let lightPixels = 0;
    let totalPixels = 0;
    let transitions = 0;
    let lastIsDark = null;
    
    for (let y = region.y - region.r; y <= region.y + region.r; y++) {
      if (y < 0 || y >= height) continue;
      lastIsDark = null;
      for (let x = region.x - region.r; x <= region.x + region.r; x++) {
        if (x < 0 || x >= width) continue;
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];
        if (a === 0) continue;
        
        const gray = (r + g + b) / 3;
        const isDark = gray < 128;
        totalPixels++;
        if (isDark) darkPixels++; else lightPixels++;
        
        if (lastIsDark !== null && lastIsDark !== isDark) transitions++;
        lastIsDark = isDark;
      }
    }
    
    const darkPct = totalPixels > 0 ? (darkPixels / totalPixels * 100).toFixed(1) : 0;
    const lightPct = totalPixels > 0 ? (lightPixels / totalPixels * 100).toFixed(1) : 0;
    
    // Text creates many transitions (edges of letters)
    const hasText = transitions > 50;
    
    console.log(`  ${region.name}: dark=${darkPct}% light=${lightPct}% transitions=${transitions} ${hasText ? '★ TEXT' : ''}`);
  }
  
  // Also check for specific colors - station name halo (ground color)
  // Light theme: ground = #f5f3ef (light), name = #161c28 (dark)
  // Dark theme: ground = #0e141d (dark), name = #f3f5f9 (light)
  // Halo is ground color, text is name color
  
  // Look for halo-like patterns (ground color pixels around text)
  let haloPixels = 0;
  const groundColor = isDarkTheme ? [14, 20, 29] : [245, 243, 239]; // RGB
  const nameColor = isDarkTheme ? [243, 245, 249] : [22, 28, 40];
  
  for (let y = 0; y < height; y += 10) {
    for (let x = 0; x < width; x += 10) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      
      // Check if close to ground color (halo)
      const dr = r - groundColor[0];
      const dg = g - groundColor[1];
      const db = b - groundColor[2];
      if (dr*dr + dg*dg + db*db < 1000) haloPixels++;
    }
  }
  
  console.log(`  Halo-like pixels (sampled): ${haloPixels}`);
  
  return { width, height };
}

async function main() {
  const files = [
    'qa/947-station-names/light-z14-union-station-hub.png',
    'qa/947-station-names/dark-z14-union-station-hub.png',
    'qa/947-station-names/light-z12-ball-arena.png',
    'qa/947-station-names/dark-z12-ball-arena.png',
    'qa/947-station-names/light-z14-empower-field.png',
    'qa/947-station-names/dark-z14-empower-field.png',
    'qa/947-station-names/light-z14-sky-ridge.png',
    'qa/947-station-names/dark-z14-sky-ridge.png',
    'qa/947-station-names/light-z16-belleview.png',
    'qa/947-station-names/dark-z16-belleview.png',
    'qa/947-station-names/light-z10-union-station.png',
    'qa/947-station-names/dark-z10-union-station.png',
    'qa/947-station-names/light-z16-union-station.png',
    'qa/947-station-names/dark-z16-union-station.png',
  ];
  
  for (const f of files) {
    await analyzeImage(f);
  }
}

main().catch(console.error);