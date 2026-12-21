// Mappa stradale: Google Map Tiles se il server ha GOOGLE_MAPS_KEY, altrimenti OpenStreetMap.
const R=6371000,RAD=Math.PI/180,cache=new Map();
let url='https://tile.openstreetmap.org/{z}/{x}/{y}.png',credit='© OpenStreetMap contributors';
const redraw=()=>window.dispatchEvent(new Event('liberate:tile'));
(async()=>{try{
 const {key}=await(await fetch('/map-config')).json();if(!key)return;
 const r=await fetch('https://tile.googleapis.com/v1/createSession?key='+key,{method:'POST',referrerPolicy:'origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({mapType:'roadmap',language:'it-IT',region:'IT'})});
 const {session}=await r.json();if(!session)return;
 url='https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session='+session+'&key='+key;credit='Google · Dati mappa © Google';cache.clear();redraw();
}catch{}})();
// Stessa proiezione locale usata dal server (game.js coordinates()).
export const toLocal=(o,lat,lon)=>({x:(lon-o.lon)*RAD*R*Math.cos(o.lat*RAD)+(o.base_x||0),y:(lat-o.lat)*RAD*R+(o.base_y||0)});
export const toLatLon=(o,x,y)=>({lat:o.lat+(y-(o.base_y||0))/(RAD*R),lon:o.lon+(x-(o.base_x||0))/(RAD*R*Math.cos(o.lat*RAD))});
export const lonToTileX=(lon,z)=>(lon+180)/360*2**z;
export const latToTileY=(lat,z)=>(1-Math.log(Math.tan(lat*RAD)+1/Math.cos(lat*RAD))/Math.PI)/2*2**z;
export const tileXToLon=(x,z)=>x/2**z*360-180;
export const tileYToLat=(y,z)=>Math.atan(Math.sinh(Math.PI*(1-2*y/2**z)))/RAD;
function tile(z,x,y){
 const key=z+'/'+x+'/'+y;let img=cache.get(key);
 if(!img){
  if(cache.size>300)cache.delete(cache.keys().next().value);
  img=new Image();img.referrerPolicy='origin';img.decoding='async';img.onload=redraw;img.src=url.replace('{z}',z).replace('{y}',y).replace('{x}',x);cache.set(key,img);
 }
 return img;
}
// o: {lat,lon,base_x,base_y}; toScreen(x,y)->[sx,sy]; toWorld(sx,sy)->[x,y]; u: pixel per metro.
export function drawStreet(ctx,o,{w,h,toScreen,toWorld,u}){
 // Solo il quadrato di lato 2*raggio attorno alla base: fuori non si scarica e non si disegna nulla.
 const r=o.radius,bx=o.base_x||0,by=o.base_y||0;if(!(r>0))return;
 let z=Math.max(2,Math.min(19,Math.round(Math.log2(156543.03*Math.cos(o.lat*RAD)*u))));
 const [vx0,vy1]=toWorld(0,0),[vx1,vy0]=toWorld(w,h);// vy0 = sud, vy1 = nord
 const x0=Math.max(vx0,bx-r),x1=Math.min(vx1,bx+r),y0=Math.max(vy0,by-r),y1=Math.min(vy1,by+r);
 if(x0>=x1||y0>=y1)return;
 const nw=toLatLon(o,x0,y1),se=toLatLon(o,x1,y0),[cl,ct]=toScreen(x0,y1),[cr,cb]=toScreen(x1,y0);
 let a,b,c,d;
 for(;;){
  a=Math.floor(lonToTileX(nw.lon,z));b=Math.floor(lonToTileX(se.lon,z));c=Math.floor(latToTileY(nw.lat,z));d=Math.floor(latToTileY(se.lat,z));
  if((b-a+1)*(d-c+1)<=36||z<=2)break;z--;
 }
 ctx.save();ctx.beginPath();ctx.rect(cl,ct,cr-cl,cb-ct);ctx.clip();
 for(let ty=c;ty<=d;ty++)for(let tx=a;tx<=b;tx++){
  const img=tile(z,tx,ty);if(!img.complete||!img.naturalWidth)continue;
  const p0=toLocal(o,tileYToLat(ty,z),tileXToLon(tx,z)),p1=toLocal(o,tileYToLat(ty+1,z),tileXToLon(tx+1,z));
  const [sx0,sy0]=toScreen(p0.x,p0.y),[sx1,sy1]=toScreen(p1.x,p1.y);
  ctx.drawImage(img,sx0,sy0,sx1-sx0+.6,sy1-sy0+.6);
 }
 ctx.restore();
 ctx.font='10px system-ui';ctx.textAlign='right';ctx.fillStyle='rgba(0,0,0,.7)';ctx.fillRect(w-14-ctx.measureText(credit).width,h-20,ctx.measureText(credit).width+12,17);ctx.fillStyle='#fff';ctx.fillText(credit,w-8,h-8);ctx.textAlign='left';
}
// Oscura tutto fuori dalla zona e traccia il perimetro.
export function drawZone(ctx,{w,h,cx,cy,r}){
 ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);ctx.arc(cx,cy,r,0,Math.PI*2);ctx.fillStyle='rgba(4,8,8,.55)';ctx.fill('evenodd');ctx.restore();
 ctx.save();ctx.strokeStyle='#ffc857';ctx.lineWidth=2.5;ctx.shadowColor='#000';ctx.shadowBlur=4;ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.stroke();ctx.restore();
}
