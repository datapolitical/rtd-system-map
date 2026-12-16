// F4 ownership captures: bridge-under crossings. Serves the built public/.
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [label='after', base='http://127.0.0.1:8788'] = process.argv.slice(2);
const out=`qa/f4-halo/${label}`; mkdirSync(out,{recursive:true});
const phone={...devices['iPhone 14']}; delete phone.defaultBrowserType;
const views={empower:[14,39.742,-105.0215], union:[14.8,39.758,-104.996]};
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
for(const theme of ['light','dark']){
 const ctx=await b.newContext({...phone,colorScheme:theme,serviceWorkers:'block'});
 const page=await ctx.newPage();
 for(const [k,[z,la,lo]] of Object.entries(views)){
  await page.goto(`${base}/?tiles=loose&theme=${theme}&qa=f4-${label}#${z}/${la}/${lo}`);
  await page.waitForFunction(()=>window.sheetsReady&&window.sheetsAll&&!window.sheetsMap.isMoving()&&window.sheetsMap.isStyleLoaded()&&window.sheetsMap.areTilesLoaded(),null,{timeout:120000});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await page.waitForTimeout(1500);
  await page.waitForFunction(()=>!window.sheetsMap.isMoving()&&window.sheetsMap.areTilesLoaded(),null,{timeout:60000});
  const diag=await page.evaluate(() => { const m=window.sheetsMap; const layers=m.getStyle().layers.filter(l=>l.id.startsWith('bridge-under')); const caps=layers.map(l=>l.layout&&l.layout['line-cap']); const feats=layers.map(l=>m.queryRenderedFeatures({layers:[l.id]}).length); return {caps, feats}; });
  console.log('DIAG',label,theme,k,JSON.stringify(diag));
  await page.screenshot({path:`${out}/${k}-${theme}.png`});
  console.log('shot',label,theme,k);
 }
 await ctx.close();
}
await b.close();
