import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const BASE=(process.env.BASE||'http://127.0.0.1:8788').replace(/\/$/,'');
const OUT=new URL('./png',import.meta.url).pathname;
await mkdir(OUT,{recursive:true});
const shots=[
 {name:'network-z8.15',z:8.15,lat:39.75,lon:-105.0},
 {name:'downtown-z8.15',z:8.15,lat:39.7528,lon:-105.0003},
 {name:'union-z16.6',z:16.6,lat:39.7536,lon:-105.00067},
 {name:'civic-z16.6',z:16.6,lat:39.74106,lon:-104.9868},
 {name:'union-z16',z:16,lat:39.7536,lon:-105.00067},
];
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const manifest=[];
try{ for(const theme of ['light','dark']){
 for(const s of shots){
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2,colorScheme:theme,serviceWorkers:'block'});
  const page=await ctx.newPage(); const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('live','off'));
  await page.goto(BASE+'/?theme='+theme+'#'+s.z+'/'+s.lat+'/'+s.lon,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.sheetsReady&&window.sheetsMap&&!window.sheetsMap.isMoving()&&window.sheetsMap.loaded()&&window.sheetsMap.isStyleLoaded()&&window.sheetsMap.areTilesLoaded(),null,{timeout:90000}).catch(()=>{});
  await page.waitForTimeout(4000);
  await page.waitForFunction(()=>window.sheetsMap&&window.sheetsMap.areTilesLoaded()&&window.sheetsMap.isStyleLoaded(),null,{timeout:60000}).catch(()=>{});
  await page.waitForTimeout(1000);
  const file=s.name+'-'+theme+'.png';
  await page.screenshot({path:path.join(OUT,file)});
  const facts=await page.evaluate(()=>{const m=window.sheetsMap;return m?{zoom:m.getZoom(),center:[m.getCenter().lng,m.getCenter().lat]}:null}).catch(()=>null);
  console.log(file,'z',facts?.zoom,'errors',errors.length); manifest.push({...s,theme,file,actual:facts,errors:[...new Set(errors)]});
  await ctx.close();
 }} } finally{ await browser.close(); }
await writeFile(path.join(path.dirname(OUT),'manifest.json'),JSON.stringify(manifest,null,2));
