// PR814 bridge-under halo (+5 -> +1.6) before/after. Usage: node qa/814-halo/capture.mjs <label> [base]
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [label='after', base='http://127.0.0.1:8788'] = process.argv.slice(2);
const out=`qa/814-halo/${label}`; mkdirSync(out,{recursive:true});
const phone={...devices['iPhone 14']}; delete phone.defaultBrowserType;
const views={empower:[13.8,39.7515,-105.0185], union:[13.8,39.7565,-104.9985]};
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
for(const theme of ['light','dark']){
 const ctx=await b.newContext({...phone,colorScheme:theme,serviceWorkers:'block'});
 const page=await ctx.newPage();
 for(const [k,[z,la,lo]] of Object.entries(views)){
  await page.goto(`${base}/?tiles=loose&theme=${theme}&qa=814-${label}#${z}/${la}/${lo}`);
  await page.waitForFunction(()=>window.sheetsReady&&window.sheetsAll&&!window.sheetsMap.isMoving()&&window.sheetsMap.isStyleLoaded()&&window.sheetsMap.areTilesLoaded(),null,{timeout:90000});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await page.waitForTimeout(1500);
  await page.waitForFunction(()=>!window.sheetsMap.isMoving()&&window.sheetsMap.areTilesLoaded(),null,{timeout:60000});
  const buf=await page.screenshot({path:`${out}/${k}-${theme}-${label}.png`});
  console.log(theme,k,'bytes',buf.length);
 }
 await ctx.close();
}
await b.close();
