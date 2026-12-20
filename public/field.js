import {drawSatellite,drawZone,toLocal} from '/satmap.js';
const $=id=>document.getElementById(id);
let watch=null,lastSent=0,originReady=false,connected=false;
const act=(type,payload={})=>window.liberateAction?.(type,payload);
function status(text){if($('gpsStatus'))$('gpsStatus').textContent=text}
function stop(){
 if(watch!==null){navigator.geolocation.clearWatch(watch);watch=null;lastSent=0;act('GPS_STOP')}
 if($('gpsToggle'))$('gpsToggle').textContent='Condividi posizione';
 status('Condivisione disattivata');
}
let lastState=null;
function drawPlayerMap(s){
 const c=$('playerMap'),z=s?.game?.zone;if(!c)return;c.hidden=!z;if(!z||document.hidden)return;
 const w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
 const d=Math.min(devicePixelRatio||1,2);if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
 const ctx=c.getContext('2d');ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#0d1718';ctx.fillRect(0,0,w,h);
 const u=Math.min(w,h)/(z.radius*2.3),cx=z.base_x,cy=z.base_y;
 const screen=(x,y)=>[w/2+(x-cx)*u,h/2-(y-cy)*u],world=(sx,sy)=>[cx+(sx-w/2)/u,cy-(sy-h/2)/u];
 drawSatellite(ctx,z,{w,h,toScreen:screen,toWorld:world,u});
 const [bx,by]=screen(cx,cy);drawZone(ctx,{w,h,cx:bx,cy:by,r:z.radius*u});
 const dot=(x,y,color,r)=>{const [sx,sy]=screen(x,y);ctx.fillStyle=color;ctx.strokeStyle='#0a1112';ctx.lineWidth=2;ctx.beginPath();ctx.arc(sx,sy,r,0,Math.PI*2);ctx.fill();ctx.stroke()};
 dot(cx,cy,'#c7d9d3',6);
 for(const t of s.tokens_nearby||[])dot(t.x,t.y,'#f2d95c',5);
 const me=s.me;if(me&&Number.isFinite(me.x)&&me.gps_at&&Date.now()-me.gps_at<15000)dot(me.x,me.y,'#78e3b2',7);
}
function tokenInfo(s){
 const el=$('tokenStatus');if(!el)return;const tp=s.token_progress;
 if(!tp||!tp.total){el.textContent='';return}
 let t='Token raccolti: '+tp.collected+'/'+tp.total;
 const me=s.me,near=(s.tokens_nearby||[]).map(k=>Math.hypot(k.x-me.x,k.y-me.y)).sort((a,b)=>a-b)[0];
 if(near!==undefined)t+=' · token vicino a '+Math.round(near)+' m';
 el.textContent=t;
}
if($('gpsToggle')){
 $('gpsToggle').onclick=()=>{
  if(watch!==null){stop();return}
  if(!connected||!originReady){status('Attendi il riferimento GPS del Centralinista.');return}
  if(!navigator.geolocation){status('GPS non disponibile in questo browser.');return}
  status('In attesa del permesso…');
  watch=navigator.geolocation.watchPosition(p=>{
   const now=Date.now();if(now-lastSent<4000)return;
   if(act('GPS',{lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy})){lastSent=now;status('Posizione condivisa con il Centralinista')}
  },e=>{stop();status('GPS non disponibile · '+e.message)},{enableHighAccuracy:true,maximumAge:3000,timeout:15000});
  $('gpsToggle').textContent='Interrompi condivisione';
 };
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&watch!==null)stop()});
 window.addEventListener('liberate:state',e=>{originReady=e.detail.state.game.origin_set;connected=true;tokenInfo(e.detail.state);lastState=e.detail.state});
setInterval(()=>drawPlayerMap(lastState),500);
 window.addEventListener('liberate:disconnected',()=>{connected=false;if(watch!==null)stop()});
}
if($('fieldEvidence'))$('fieldEvidence').onsubmit=e=>{
 e.preventDefault();
 if(act('ADD_EVIDENCE',{title:$('fieldTitle').value,description:$('fieldDescription').value,category:$('fieldCategory').value})){
  $('fieldEvidence').reset();$('fieldResult').textContent='Segnalazione inviata al Centralinista.';
 }
};
if($('renameForm'))$('renameForm').onsubmit=e=>{
 e.preventDefault();if(act('SET_NAME',{name:$('newName').value})){$('newName').value='';$('nameResult').textContent='Richiesta inviata.'}
};
