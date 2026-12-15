import {readFileSync} from 'node:fs';
import {busStreets,sheetAt,toPx} from './scripts/lib/sheets.mjs';
const streets=JSON.parse(readFileSync('public/data/streets.geojson','utf8'));
const zoom=11.75, sheet=sheetAt(zoom), drawn=busStreets(streets,sheet,[],[],[]);
const cx=toPx([-105.0003,39.7528],zoom), BOX=900, mpp=40075016.686*Math.cos(39.7528*Math.PI/180)/(512*2**zoom);
const distSeg=(p,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy||1e-9,t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l2));return Math.hypot(p[0]-(a[0]+dx*t),p[1]-(a[1]+dy*t))};
const segs=[];
for(const f of streets.features){if(f.geometry.type!=='LineString')continue;const pts=f.geometry.coordinates.map(c=>toPx(c,zoom));for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];if(Math.hypot((a[0]+b[0])/2-cx[0],(a[1]+b[1])/2-cx[1])<BOX)segs.push([a,b])}}
const CELL=40,grid=new Map();
for(const s of segs){const k=`${Math.floor((s[0][0]+s[1][0])/2/CELL)},${Math.floor((s[0][1]+s[1][1])/2/CELL)}`;(grid.get(k)??grid.set(k,[]).get(k)).push(s)}
const near=p=>{let best=Infinity;const gx=Math.floor(p[0]/CELL),gy=Math.floor(p[1]/CELL);for(let r=1;r<=6&&best===Infinity;r++)for(let dx=-r;dx<=r;dx++)for(let dy=-r;dy<=r;dy++)for(const s of grid.get(`${gx+dx},${gy+dy}`)??[])best=Math.min(best,distSeg(p,s[0],s[1]));return best};
const ds=[];
for(const st of drawn)for(const p of st.path){if(Math.hypot(p[0]-cx[0],p[1]-cx[1])>BOX)continue;const d=near(p)*mpp;if(isFinite(d))ds.push(d)}
ds.sort((a,b)=>a-b);
const buckets=[0,5,10,20,30,40,60,80,100,150,1e9];const hist=[];
for(let i=0;i<buckets.length-1;i++)hist.push(ds.filter(d=>d>=buckets[i]&&d<buckets[i+1]).length);
const q=p=>ds[Math.floor(p*(ds.length-1))]?.toFixed(1);
console.log(JSON.stringify({n:ds.length,max:ds.at(-1)?.toFixed(1),p50:q(.5),p90:q(.9),p95:q(.95),p99:q(.99),over20:ds.filter(d=>d>20).length,over40:ds.filter(d=>d>40).length,over60:ds.filter(d=>d>60).length,over80:ds.filter(d=>d>80).length,over100:ds.filter(d=>d>100).length,hist_buckets:buckets.slice(0,-1),hist}));
