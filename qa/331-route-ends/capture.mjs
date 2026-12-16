// #331 route-end labels: picked-route termini at z12/z16, light+dark.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const BASE=(process.argv[2]??'http://127.0.0.1:8788').replace(/\/$/,'');
const OUT=path.dirname(new URL(import.meta.url).pathname);
const shots=[
 {name:'route15-union-z12',pick:{mode:'bus',route:'15'},zoom:12,centre:[-105.0006,39.7534]},
 {name:'route15-union-z16',pick:{mode:'bus',route:'15'},zoom:16,centre:[-105.0006,39.7534]},
 {name:'route15-otherend-z16',pick:{mode:'bus',route:'15'},zoom:16,centre:[-104.8231,39.7401]},
 {name:'routeA-union-z16',pick:{mode:'rail',route:'A'},zoom:16,centre:[-105.0006,39.7534]},
];
await mkdir(OUT,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const manifest={base:BASE,shots:[]};
for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,colorScheme:theme,serviceWorkers:'block'});
 const page=await ctx.newPage(); const errors=[]; page.on('pageerror',e=>errors.push(e.message));
 for(const s of (theme==='dark'? shots.slice(0,2): shots)){
   const hash=`#${s.zoom}/${s.centre[1]}/${s.centre[0]}/${s.pick.mode}/${encodeURIComponent(s.pick.route)}`;
   try{
     await page.goto(`${BASE}/?theme=${theme}${hash}`);
     await page.waitForFunction((pk)=>{ const m=window.sheetsMap; const src=m?.getSource('route-ends'); const n=src?._data?.features?.length??0; return window.sheetsReady&&window.sheetsAll&&m&&!m.isMoving()&&m.loaded()&&window.sheetsPick?.route===pk.route&&n>0; }, s.pick, {timeout:60000});
     await page.waitForTimeout(1500);
   }catch(e){ errors.push('shot:'+s.name+':'+e.message); }
   const file=`${s.name}-${theme}.png`;
   await page.screenshot({path:path.join(OUT,file)}).catch(()=>{});
   manifest.shots.push({...s,theme,file,errors:[...errors]});
   await writeFile(path.join(OUT,'manifest.json'),JSON.stringify(manifest,null,2));
    try{ const dbg=await page.evaluate(()=>{ try{ const m=window.sheetsMap; const ends=m.queryRenderedFeatures({layers:['route-ends']}); const srcs=Object.keys(m.getStyle().sources).filter(k=>k.startsWith('sheet-')); const stations=[]; for(const src of srcs){ try{ stations.push(...m.querySourceFeatures(src,{sourceLayer:'_geojsonTileLayer',filter:['all',['==',['get','kind'],'station'],['==',['get','shape'],'name']] }).map(f=>({src,text:f.properties.text,edge:f.properties.edge??null,at:f.geometry.coordinates}))); }catch(e){ stations.push({src,err:String(e)}); } } const proj=(c)=>{const q=m.project(c); return [q.x,q.y];}; const rows=[]; for(const e of ends){ const at=proj(e.geometry.coordinates); for(const f of stations){ if(!f.text||!/union|colfax/i.test(f.text)) continue; const fp=proj(f.at); rows.push({end:e.properties.name,endAt:e.geometry.coordinates,stationText:f.text,stationAt:f.at,edge:f.edge,distPx:Math.round(Math.hypot(fp[0]-at[0],fp[1]-at[1]))}); } } return {zoom:m.getZoom(),ends:ends.map(e=>({name:e.properties.name,at:e.geometry.coordinates})),rows,stationCount:stations.length}; }catch(e){ return {err:String(e&&e.stack||e)}; } }); await writeFile(path.join(OUT,`debug-${s.name}-${theme}.json`),JSON.stringify(dbg,null,2)); }catch(e){ await writeFile(path.join(OUT,`debug-${s.name}-${theme}.json`),JSON.stringify({outerErr:String(e)},null,2)); }
  }
  await ctx.close();
}
await writeFile(path.join(OUT,'manifest.json'),JSON.stringify(manifest,null,2));
await browser.close();
console.log('shots',manifest.shots.length);
