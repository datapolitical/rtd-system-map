// PR814 bridge-under halo (+5 -> +1.6) before/after. Usage: node qa/814-halo/capture.mjs <label> [base]
import { chromium, devices } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
const [label='after', base='http://127.0.0.1:8788'] = process.argv.slice(2);
const out=`qa/814-halo/${label}`; mkdirSync(out,{recursive:true});
const phone={...devices['iPhone 14']}; delete phone.defaultBrowserType;
const views={empower:[14.3,39.7475,-105.0195], union:[14.8,39.758,-104.996]};
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
for(const theme of ['light','dark']){
 const ctx=await b.newContext({...phone,colorScheme:theme,serviceWorkers:'block'});
 const page=await ctx.newPage();
 // Serve style.js straight from disk so before/after cannot be HTTP-cached identical.
 await page.route('**/js/sheets/style.js*', async (r) => { await r.fulfill({ contentType: 'text/javascript', body: readFileSync('public/js/sheets/style.js') }); });
 for(const [k,[z,la,lo]] of Object.entries(views)){
  await page.goto(`${base}/?tiles=loose&theme=${theme}&qa=814-${label}#${z}/${la}/${lo}`);
  await page.waitForFunction(()=>window.sheetsReady&&window.sheetsAll&&!window.sheetsMap.isMoving()&&window.sheetsMap.isStyleLoaded()&&window.sheetsMap.areTilesLoaded(),null,{timeout:90000});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await page.waitForTimeout(1500);
  await page.waitForFunction(()=>!window.sheetsMap.isMoving()&&window.sheetsMap.areTilesLoaded(),null,{timeout:60000});
  const diag=await page.evaluate(() => { const m=window.sheetsMap; const layers=m.getStyle().layers.filter(l=>l.id.startsWith('bridge-under')); const feats=layers.map(l=>m.queryRenderedFeatures({layers:[l.id]}).length); return {haloAdd: layers.map(l=>{const w=l.paint['line-width']; return Array.isArray(w)?w[w.length-1]:w;}), feats}; });
  console.log('DIAG',label,theme,k,JSON.stringify(diag));
  const buf=await page.screenshot({path:`${out}/${k}-${theme}-${label}.png`});
  console.log(theme,k,'bytes',buf.length);
 }
 await ctx.close();
}
await b.close();
