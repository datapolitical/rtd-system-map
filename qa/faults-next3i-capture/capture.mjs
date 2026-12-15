import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const targets=[
 {id:'d65d62ee0c11',zoom:9.9,lat:39.61769,lng:-105.09783},
 {id:'580d2ae7a945',zoom:11.9,lat:39.75979,lng:-104.98689},
 {id:'c14d5ef2c965',zoom:10.9,lat:39.98716,lng:-105.28273}];
const browser=await chromium.launch({args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist']}).catch(()=>chromium.launch());
const info=[];
for(const t of targets) for(const theme of ['dark','light']){
 const ctx=await browser.newContext({viewport:{width:402,height:874},deviceScaleFactor:2,colorScheme:theme,serviceWorkers:'block'});
 const page=await ctx.newPage();
 const url=`https://rtd-system-map.pages.dev/?theme=${theme}#${t.zoom}/${t.lat}/${t.lng}`;
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.sheetsReady&&Boolean(window.sheetsMap),null,{timeout:120000});
 await page.waitForFunction(()=>!document.querySelector('#poster'),null,{timeout:120000});
 await page.waitForFunction(()=>{const m=window.sheetsMap;return !m.isMoving()&&m.isStyleLoaded()&&m.areTilesLoaded();},null,{timeout:120000});
 await page.waitForTimeout(1500);
 const feats=await page.evaluate(()=>{const m=window.sheetsMap;const layers=m.getStyle().layers.map(l=>l.id).filter(id=>!/(place|name|label|water|road|background|boundary|shield)/i.test(id));let n=0;for(const id of layers){try{n+=m.queryRenderedFeatures({layers:[id]}).length}catch{}}return {transitLayers:layers.length,transitFeats:n};});
 const name=`${t.id}-${theme}`; await page.screenshot({path:`qa/faults-next3i-capture/${name}.png`});
 info.push({id:name,url,...t,...feats}); console.log(name,feats.transitFeats);
 await ctx.close();
}
writeFileSync('qa/faults-next3i-capture/info.json',JSON.stringify(info,null,2));
await browser.close();
