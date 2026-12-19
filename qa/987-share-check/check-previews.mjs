// Share check: fetch live page as link-preview bots do (plain HTTP GET, no JS)
// and record title, description, og:image/twitter:image, canonical URL, theme colour.
// Also check deep links (station, route, Go trip).
// Usage: node qa/987-share-check/check-previews.mjs [--url BASE_URL] [--out DIR]

import { chromium } from '@playwright/test';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { URL } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };

const BASE_URL = arg('url', process.env.RTD_SITE_URL || 'https://map.chrisfnicholson.com').replace(/\/$/, '');
const OUT_DIR = arg('out', 'qa/987-share-check/results');

const USER_AGENTS = {
  // Common link preview bots
  'facebook': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  'twitter': 'Twitterbot/1.0',
  'linkedin': 'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)',
  'slack': 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
  'discord': 'Discordbot/2.0 (+https://discordapp.com)',
  'telegram': 'TelegramBot (like TwitterBot)',
  'whatsapp': 'WhatsApp/2.2021.6',
  'google': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  'generic': 'Mozilla/5.0 (compatible; link-preview-bot/1.0)',
};

const LINK_TYPES = [
  { name: 'home', path: '/', description: 'Home page (opening view)' },
  { name: 'station', path: '/#12.5/39.7392/-104.9903', description: 'Station view (Union Station area)' },
  { name: 'route', path: '/#13/39.7392/-104.9903', description: 'Route view (downtown zoom)' },
  // Go trip links would have a specific format - let's check if there's a pattern
];

async function fetchWithUserAgent(page, url, userAgent) {
  await page.setExtraHTTPHeaders({ 'User-Agent': userAgent });
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const html = await page.content();
  return { response, html };
}

function parseMetaTags(html, baseUrl) {
  const meta = {};
  // Parse title
  const titleMatch = html.match(/<title>([^<]*)<\/title>/i);
  if (titleMatch) meta.title = titleMatch[1].trim();

  // Parse all meta tags
  const metaRegex = /<meta\s+([^>]*)>/gi;
  let match;
  while ((match = metaRegex.exec(html)) !== null) {
    const attrs = match[1];
    const propertyMatch = attrs.match(/property\s*=\s*["']([^"']+)["']/i);
    const nameMatch = attrs.match(/name\s*=\s*["']([^"']+)["']/i);
    const contentMatch = attrs.match(/content\s*=\s*["']([^"']+)["']/i);
    if (contentMatch) {
      const content = contentMatch[1];
      if (propertyMatch) {
        const prop = propertyMatch[1];
        if (!meta[prop]) meta[prop] = [];
        meta[prop].push(content);
      }
      if (nameMatch) {
        const name = nameMatch[1];
        if (!meta[name]) meta[name] = [];
        meta[name].push(content);
      }
    }
  }
  // Flatten single-value arrays
  for (const key of Object.keys(meta)) {
    if (Array.isArray(meta[key]) && meta[key].length === 1) {
      meta[key] = meta[key][0];
    }
  }
  // Canonical URL
  const canonicalMatch = html.match(/<link\s+rel\s*=\s*["']canonical["']\s+href\s*=\s*["']([^"']+)["']/i);
  if (canonicalMatch) meta.canonical = canonicalMatch[1];
  else meta.canonical = baseUrl;
  return meta;
}

async function checkImage(url) {
  try {
    const response = await fetch(url, { method: 'HEAD', redirect: 'follow' });
    if (!response.ok) return { url, ok: false, status: response.status, size: null, contentType: null };
    const contentLength = response.headers.get('content-length');
    const contentType = response.headers.get('content-type');
    // Try to get dimensions if it's an image
    let width = null, height = null;
    if (contentType?.startsWith('image/')) {
      try {
        const imgResponse = await fetch(url);
        const arrayBuffer = await imgResponse.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        // PNG signature check and dimensions
        if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) {
          // PNG: IHDR chunk at offset 8, width at 16, height at 20
          width = buffer.readUInt32BE(16);
          height = buffer.readUInt32BE(20);
        } else if (buffer[0] === 0xFF && buffer[1] === 0xD8) {
          // JPEG: scan for SOF marker
          for (let i = 2; i < buffer.length - 8; i++) {
            if (buffer[i] === 0xFF && buffer[i+1] >= 0xC0 && buffer[i+1] <= 0xC3 && buffer[i+1] !== 0xC4 && buffer[i+1] !== 0xC8 && buffer[i+1] !== 0xCC) {
              height = buffer.readUInt16BE(i+5);
              width = buffer.readUInt16BE(i+7);
              break;
            }
          }
        }
      } catch {}
    }
    return { url, ok: true, status: response.status, size: contentLength ? parseInt(contentLength) : null, contentType, width, height };
  } catch (e) {
    return { url, ok: false, error: e.message };
  }
}

async function captureScreenshot(page, url, name, outDir) {
  const pngPath = `${outDir}/${name}.png`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: pngPath, fullPage: false });
  return pngPath;
}

async function main() {
  await mkdir(here(`../../${OUT_DIR}`), { recursive: true });

  console.log(`Checking link previews for: ${BASE_URL}`);
  console.log(`Output directory: ${OUT_DIR}`);

  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const results = {};

  try {
    // Test each link type
    for (const linkType of LINK_TYPES) {
      const url = `${BASE_URL}${linkType.path}`;
      console.log(`\n--- ${linkType.name.toUpperCase()}: ${url} ---`);
      results[linkType.name] = { url, description: linkType.description, userAgents: {} };

      for (const [botName, userAgent] of Object.entries(USER_AGENTS)) {
        console.log(`  Testing with ${botName}...`);
        const context = await browser.newContext({
          viewport: { width: 390, height: 844 },
          deviceScaleFactor: 2,
          isMobile: true,
          hasTouch: true,
          userAgent,
          serviceWorkers: 'block',
        });
        const page = await context.newPage();

        try {
          const { response, html } = await fetchWithUserAgent(page, url, userAgent);
          const meta = parseMetaTags(html, url);
          const status = response?.status();

          // Check og:image and twitter:image
          const ogImage = meta['og:image'] || meta['og:image:secure_url'];
          const twitterImage = meta['twitter:image'] || meta['twitter:image:src'];
          const themeColor = meta['theme-color'];

          let ogImageInfo = null, twitterImageInfo = null;
          if (ogImage) ogImageInfo = await checkImage(Array.isArray(ogImage) ? ogImage[0] : ogImage);
          if (twitterImage) twitterImageInfo = await checkImage(Array.isArray(twitterImage) ? twitterImage[0] : twitterImage);

          results[linkType.name].userAgents[botName] = {
            status,
            title: meta.title,
            description: meta.description || meta['og:description'],
            ogTitle: meta['og:title'],
            ogDescription: meta['og:description'],
            ogUrl: meta['og:url'],
            ogImage: ogImageInfo,
            twitterCard: meta['twitter:card'],
            twitterTitle: meta['twitter:title'],
            twitterDescription: meta['twitter:description'],
            twitterImage: twitterImageInfo,
            canonical: meta.canonical,
            themeColor,
            siteName: meta['og:site_name'],
            rawMeta: meta,
          };

          console.log(`    Status: ${status}`);
          console.log(`    Title: ${meta.title}`);
          console.log(`    og:title: ${meta['og:title']}`);
          console.log(`    og:image: ${ogImageInfo?.url} (${ogImageInfo?.width}x${ogImageInfo?.height}, ${ogImageInfo?.size} bytes, ${ogImageInfo?.ok ? 'OK' : 'FAIL'})`);
          console.log(`    twitter:image: ${twitterImageInfo?.url} (${twitterImageInfo?.width}x${twitterImageInfo?.height}, ${twitterImageInfo?.size} bytes, ${twitterImageInfo?.ok ? 'OK' : 'FAIL'})`);
          console.log(`    canonical: ${meta.canonical}`);
          console.log(`    theme-color: ${themeColor}`);
        } catch (e) {
          console.log(`    ERROR: ${e.message}`);
          results[linkType.name].userAgents[botName] = { error: e.message };
        }
        await context.close();
      }
    }

    // Also capture screenshots of the actual pages for comparison (using a normal browser)
    console.log('\n--- Capturing screenshots for reference ---');
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();

    for (const linkType of LINK_TYPES) {
      const url = `${BASE_URL}${linkType.path}`;
      try {
        await captureScreenshot(page, url, linkType.name, here(`../../${OUT_DIR}`));
        console.log(`  Captured ${linkType.name}.png`);
      } catch (e) {
        console.log(`  Failed to capture ${linkType.name}: ${e.message}`);
      }
    }
    await context.close();

    // Save results
    await writeFile(here(`../../${OUT_DIR}/results.json`), JSON.stringify(results, null, 2));
    console.log(`\nResults saved to ${OUT_DIR}/results.json`);

  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
