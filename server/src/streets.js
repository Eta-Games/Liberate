// L'Entità cammina solo sulle strade di OpenStreetMap. Senza dati si muove in linea retta.
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),cache=new Map(),tried=new Map();
export function buildGraph(ways){ // ways: [[{x,y},...]]
 const nodes=new Map(),node=p=>{const k=p.x.toFixed(1)+','+p.y.toFixed(1);if(!nodes.has(k))nodes.set(k,{x:p.x,y:p.y,next:[]});return nodes.get(k)};
 for(const w of ways)for(let i=1;i<w.length;i++){const a=node(w[i-1]),b=node(w[i]);if(a!==b){a.next.push(b);b.next.push(a)}}
 // Si tiene solo il gruppo di strade più grande, così ogni punto è raggiungibile.
 const seen=new Set();let best=[];
 for(const n of nodes.values()){if(seen.has(n))continue;const group=[n];seen.add(n);for(const q of group)for(const m of q.next)if(!seen.has(m)){seen.add(m);group.push(m)}if(group.length>best.length)best=group}
 return best.length>1?best:null;
}
export function snap(graph,p){
 let out=null;
 for(const a of graph)for(const b of a.next){const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1))),q={x:a.x+dx*t,y:a.y+dy*t,a,b},d=dist(p,q);if(!out||d<out.d)out={...q,d}}
 return out;
}
export function route(graph,from,to){
 const s=snap(graph,from),g=snap(graph,to);
 if((s.a===g.a&&s.b===g.b)||(s.a===g.b&&s.b===g.a))return [s,g];
 const cost=new Map([[s.a,dist(s,s.a)],[s.b,dist(s,s.b)]]),prev=new Map(),open=new Set(cost.keys());
 while(open.size){let n;for(const q of open)if(!n||cost.get(q)<cost.get(n))n=q;open.delete(n);
  for(const m of n.next){const c=cost.get(n)+dist(n,m);if(c<(cost.get(m)??Infinity)){cost.set(m,c);prev.set(m,n);open.add(m)}}}
 const total=n=>(cost.get(n)??Infinity)+dist(n,g);let n=total(g.a)<total(g.b)?g.a:g.b;const path=[g];
 for(;n;n=prev.get(n))path.unshift(n);
 return [s,...path];
}
export function walk(path,step){
 const points=[path[0]];let at=path[0];
 for(let i=1;i<path.length&&step>1e-9;i++){const n=path[i],d=dist(at,n),r=d?Math.min(1,step/d):1;at={x:at.x+(n.x-at.x)*r,y:at.y+(n.y-at.y)*r};step-=d*r;points.push(at)}
 return {points,end:at,arrived:dist(at,path.at(-1))<.1};
}
const key=g=>[g.origin_lat,g.origin_lon].join();
export function graphFor(db,g){
 const row=db.prepare('SELECT data FROM streets WHERE game_id=? AND origin=?').get(g.id,key(g));if(!row)return null;
 const id=[g.id,key(g),g.base_x,g.base_y].join();
 if(!cache.has(id)){const R=6371000,rad=Math.PI/180;
  cache.set(id,buildGraph(JSON.parse(row.data).map(w=>w.map(([lat,lon])=>({x:(lon-g.origin_lon)*rad*R*Math.cos(g.origin_lat*rad)+g.base_x,y:(lat-g.origin_lat)*rad*R+g.base_y})))))}
 return cache.get(id);
}
export async function loadStreets(db,now=Date.now()){
 for(const g of db.prepare('SELECT * FROM games WHERE origin_lat IS NOT NULL').all()){
  const k=g.id+key(g);if(db.prepare('SELECT 1 FROM streets WHERE game_id=? AND origin=?').get(g.id,key(g))||now-(tried.get(k)||0)<60000)continue;tried.set(k,now);
  try{
   const q=`[out:json][timeout:20];way[highway][highway!~"motorway|trunk"](around:${Math.round((g.radius_m||150)+100)},${g.origin_lat},${g.origin_lon});out geom;`;
   const r=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',headers:{'User-Agent':'Liberate-game'},body:new URLSearchParams({data:q}),signal:AbortSignal.timeout(25000)});
   const ways=(await r.json()).elements.map(e=>(e.geometry||[]).map(p=>[p.lat,p.lon])).filter(w=>w.length>1);
   db.prepare('INSERT OR REPLACE INTO streets VALUES(?,?,?)').run(g.id,key(g),JSON.stringify(ways));console.log('Strade caricate:',ways.length);
  }catch(e){console.log('Strade non disponibili, riprovo tra un minuto:',e.message)}
 }
}
