// #331 route-end labels: picked-route termini at z12/z16, light+dark.
//
// The screenshot is taken only once the route-end layer has settled: the sheet's
// station names have arrived and no rendered end still has a same-named station
// inside the product's proximity rules. The rendered route-ends are the truth;
// the source data behind them is not readable here (a GeoJSON source's _data has
// no features), so it is never used as a count.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NEAR_END_METRES, NEAR_END_PX } from '../../public/js/sheets/route-ends.js';
const BASE=(process.argv[2]??'http://127.0.0.1:8788').replace(/\/$/,'');
const OUT=path.dirname(new URL(import.meta.url).pathname);
const TIMEOUT=120000; // the product polls up to 90 s; give the harness room
const shots=[
 {name:'route15-union-z12',pick:{mode:'bus',route:'15'},zoom:12,centre:[-105.0006,39.7534]},
 {name:'route15-union-z16',pick:{mode:'bus',route:'15'},zoom:16,centre:[-105.0006,39.7534]},
 {name:'route15-otherend-z16',pick:{mode:'bus',route:'15'},zoom:16,centre:[-104.8231,39.7401]},
 {name:'routeA-union-z16',pick:{mode:'rail',route:'A'},zoom:16,centre:[-105.0006,39.7534]},
];
// Read the live map in the page: rendered ends (the truth), every station-name
// feature per sheet source, and which ends are still near a name that repeats them.
const readMap = ({ nearM, nearPx, rows }) => {
  const m = window.sheetsMap;
  if (!m) return { err: 'no map' };
  const card = (n) => /union/i.test(String(n)) ? String(n) : String(n).replace(/\s+Station$/i, '');
  const ends = m.queryRenderedFeatures({ layers: ['route-ends'] });
  const sources = {};
  const stations = [];
  for (const src of Object.keys(m.getStyle().sources).filter((k) => k.startsWith('sheet-'))) {
    try {
      const fs = m.querySourceFeatures(src, { sourceLayer: '_geojsonTileLayer', filter: ['all', ['==', ['get', 'kind'], 'station'], ['==', ['get', 'shape'], 'name']] });
      if (fs.length) sources[src] = fs.length;
      stations.push(...fs.map((f) => ({ src, text: f.properties.text, edge: f.properties.edge ?? null, at: f.geometry.coordinates })));
    } catch (e) { sources[src] = String(e); }
  }
  const metres = 156543.03 * Math.cos(m.getCenter().lat * Math.PI / 180) / 2 ** m.getZoom();
  const near = [];
  const rowsOut = [];
  for (const e of ends) {
    if (!e.properties?.name || !e.geometry?.coordinates) continue;
    const at = m.project(e.geometry.coordinates);
    for (const f of stations) {
      if (!f.text || !f.at) continue;
      const fp = m.project(f.at);
      const px = Math.hypot(fp.x - at.x, fp.y - at.y);
      if (rows && /union|colfax/i.test(f.text)) rowsOut.push({ end: e.properties.name, endAt: e.geometry.coordinates, stationText: f.text, stationAt: f.at, src: f.src, edge: f.edge, distPx: Math.round(px) });
      if (card(f.text).trim().toLowerCase() !== card(e.properties.name).trim().toLowerCase()) continue;
      if (px <= nearPx && px * metres < nearM) near.push({ end: e.properties.name, station: f.text, src: f.src, distPx: Math.round(px) });
    }
  }
  return { activeDrawing: window.sheetsDrawing?.id ?? null, zoom: m.getZoom(), metresPerPx: metres,
    sources, stations: stations.length, renderedEnds: ends.map((e) => e.properties?.name), near, rows: rows ? rowsOut : undefined };
};
await mkdir(OUT,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const manifest={base:BASE,timeoutMs:TIMEOUT,nearMetres:NEAR_END_METRES,nearPx:NEAR_END_PX,shots:[]};
let captureToken=0;
for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,colorScheme:theme,serviceWorkers:'block'});
 const page=await ctx.newPage(); const errors=[]; page.on('pageerror',e=>errors.push(e.message));
 const read=(rows=false)=>page.evaluate(readMap,{nearM:NEAR_END_METRES,nearPx:NEAR_END_PX,rows});
 for(const s of (theme==='dark'? shots.slice(0,2): shots)){
   const token=++captureToken;
   const hash=`#${s.zoom}/${s.centre[1]}/${s.centre[0]}/${s.pick.mode}/${encodeURIComponent(s.pick.route)}`;
   try{
     await page.goto(`${BASE}/?theme=${theme}${hash}`);
     // Readiness only: a fixed map can legitimately have zero route ends.
     await page.waitForFunction((pk)=>{ const m=window.sheetsMap; return window.sheetsReady&&window.sheetsAll&&m&&!m.isMoving()&&m.loaded()&&window.sheetsPick?.route===pk.route; }, s.pick, {timeout:TIMEOUT});
   }catch(e){ errors.push('shot:'+s.name+':ready:'+e.message); }
   // Settle: keep polling while station names are missing or a rendered end is
   // still near a same-named station (the product should have dropped it). The
   // signature must hold twice so a late tile restarts the count.
   const t0=Date.now(); let last=null, stable=0, state={};
   while(Date.now()-t0<TIMEOUT && token===captureToken){
     try{ state=await read(); }catch(e){ state={err:String(e)}; }
     const sig=JSON.stringify([state.renderedEnds,state.near,state.stations]);
     if(state.stations>0 && !state.near?.length && sig===last) stable++; else stable=0;
     last=sig;
     if(state.stations>0 && !state.near?.length && stable>=2) break;
     await page.waitForTimeout(1000);
   }
   state.elapsedMs=Date.now()-t0;
   if(!(state.stations>0 && !state.near?.length)) errors.push('shot:'+s.name+':unsettled:'+JSON.stringify({renderedEnds:state.renderedEnds,stations:state.stations,near:state.near,sources:state.sources,activeDrawing:state.activeDrawing}));
   const file=`${s.name}-${theme}.png`;
   await page.screenshot({path:path.join(OUT,file)}).catch(()=>{});
   manifest.shots.push({...s,theme,file,activeDrawing:state.activeDrawing,sources:state.sources,renderedEnds:state.renderedEnds,near:state.near,stations:state.stations,elapsedMs:state.elapsedMs,errors:[...errors]});
   await writeFile(path.join(OUT,'manifest.json'),JSON.stringify(manifest,null,2));
   try{ const dbg=await read(true); await writeFile(path.join(OUT,`debug-${s.name}-${theme}.json`),JSON.stringify(dbg,null,2)); }catch(e){ await writeFile(path.join(OUT,`debug-${s.name}-${theme}.json`),JSON.stringify({outerErr:String(e),state},null,2)); }
  }
  await ctx.close();
}
await writeFile(path.join(OUT,'manifest.json'),JSON.stringify(manifest,null,2));
await browser.close();
console.log('shots',manifest.shots.length,'ends kept',manifest.shots.filter((s)=>s.renderedEnds?.length).length,'unsettled',manifest.shots.filter((s)=>!s.sources||!(s.stations>0)||s.near?.length).length);
