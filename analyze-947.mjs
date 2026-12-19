import { readFile } from 'node:fs/promises';
import { PNG } from 'pngjs';

async function analyzeImage(filename) {
  const buffer = await readFile(filename);
  const png = PNG.sync.read(buffer);
  const { width, height, data } = png;
  
  console.log(`\n=== ${filename} ===`);
  console.log(`Size: ${width}x${height}`);
  
  // Look for text-like patterns (dark pixels on light background or vice versa)
  // For station names, we're looking for text in specific areas
  
  // For z14 union station hub, we expect names around the center area
  // Let's check the middle portion of the image for text-like patterns
  
  // Convert to grayscale and look for high contrast horizontal lines (text)
  const textRegions = [];
  const centerY = Math.floor(height / 2);
  const centerX = Math.floor(width / 2);
  
  // Sample horizontal lines around center for text detection
  for (let y = centerY - 100; y <= centerY + 100; y += 10) {
    let transitions = 0;
    let lastVal = null;
    for (let x = 50; x < width - 50; x++) {
      const idx = (y * width + x) * 4;
      const gray = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
      const isDark = gray < 128;
      if (lastVal !== null && lastVal !== isDark) transitions++;
      lastVal = isDark;
    }
    if (transitions > 20) { // Text has many transitions
      textRegions.push({ y, transitions });
    }
  }
  
  console.log(`Text-like horizontal bands near center: ${textRegions.length}`);
  for (const r of textRegions.slice(0, 10)) {
    console.log(`  y=${r.y}, transitions=${r.transitions}`);
  }
  
  // Also check for specific colors that might indicate station names
  // Station names are typically dark in light theme, light in dark theme
  const isDarkTheme = filename.includes('dark-');
  
  // Check specific regions for station name positions
  // For Union Station at z14, it should be near center
  // For Ball Arena at z12, slightly south of Union Station
  // For Empower Field at z14, south-west of Union Station
  // For Sky Ridge at z14, far south
  // For Belleview at z16, south
  
  return { width, height, textRegions: textRegions.length };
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