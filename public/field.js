import {drawZone,drawStreet} from '/satmap.js';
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
 const c=$('playerMap'),z=s?.game?.zone;if(!c)return;
 const me=s?.me,positionReady=!!z&&Number.isFinite(me?.x)&&!!me?.gps_at&&Date.now()-me.gps_at<15000;
 c.hidden=!positionReady;
 if($('radarIdle')){$('radarIdle').hidden=positionReady;$('radarIdle').querySelector('small').textContent=z?'ATTIVA IL GPS PER INIZIARE':'IN ATTESA DELL’AREA DI GIOCO'}
 if(!positionReady||document.hidden)return;
 const w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
 const d=Math.min(devicePixelRatio||1,2);if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
 const ctx=c.getContext('2d');ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#0d1718';ctx.fillRect(0,0,w,h);
 const u=Math.min(w,h)/(z.radius*2.3),cx=z.base_x,cy=z.base_y;
 const screen=(x,y)=>[w/2+(x-cx)*u,h/2-(y-cy)*u];
 const [bx,by]=screen(cx,cy),radius=z.radius*u;
  drawStreet(ctx,{lat:z.lat,lon:z.lon,base_x:cx,base_y:cy},{w,h,u,toScreen:screen,toWorld:(x,y)=>[(x-w/2)/u+cx,(h/2-y)/u+cy]});
 ctx.strokeStyle='#5eab7b35';ctx.lineWidth=1;
 for(const fraction of [.25,.5,.75,1]){ctx.beginPath();ctx.arc(bx,by,radius*fraction,0,Math.PI*2);ctx.stroke()}
 ctx.beginPath();ctx.moveTo(bx,0);ctx.lineTo(bx,h);ctx.moveTo(0,by);ctx.lineTo(w,by);ctx.stroke();
 const sweep=Date.now()/1800;ctx.fillStyle='#68ce9320';ctx.beginPath();ctx.moveTo(bx,by);ctx.arc(bx,by,radius,sweep-.22,sweep);ctx.closePath();ctx.fill();
 drawZone(ctx,{w,h,cx:bx,cy:by,r:radius});
 const dot=(x,y,color,r)=>{const [sx,sy]=screen(x,y);ctx.fillStyle=color;ctx.strokeStyle='#0a1112';ctx.lineWidth=2;ctx.beginPath();ctx.arc(sx,sy,r,0,Math.PI*2);ctx.fill();ctx.stroke()};
 const diamond=(x,y,color,r)=>{const [sx,sy]=screen(x,y);ctx.fillStyle=color;ctx.strokeStyle='#0a1112';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(sx,sy-r);ctx.lineTo(sx+r,sy);ctx.lineTo(sx,sy+r);ctx.lineTo(sx-r,sy);ctx.closePath();ctx.fill();ctx.stroke()};
 dot(cx,cy,'#c7d9d3',6);
 for(const p of s.props_nearby||[])diamond(p.x,p.y,'#e4b46e',7);
 for(const e of s.sensed||[])dot(e.x,e.y,'#b36bff',9);
 dot(me.x,me.y,'#78e3b2',7);
}
function tokenInfo(s){
 const el=$('tokenStatus');if(!el)return;const tp=s.token_progress;
 if(!tp||!tp.total){el.textContent='';return}
 let t='Token raccolti: '+tp.collected+'/'+tp.total;
 const me=s.me,near=(s.tokens_nearby||[]).map(k=>Math.hypot(k.x-me.x,k.y-me.y)).sort((a,b)=>a-b)[0];
 if(near!==undefined)t+=' · token vicino a '+Math.round(near)+' m';
 el.textContent=t;
}
function propInfo(s){
 const button=$('collectPropButton');if(!button)return;
 const me=s.me,near=(s.props_nearby||[]).filter(p=>Math.hypot(p.x-me.x,p.y-me.y)<=8).sort((a,b)=>Math.hypot(a.x-me.x,a.y-me.y)-Math.hypot(b.x-me.x,b.y-me.y))[0];
 button.hidden=!near;button.dataset.prop=near?.id||'';
 if(near)button.textContent='Raccogli prop · +'+(s.game.coin_per_prop||0)+' monete';
}
if($('gpsToggle')){
 $('gpsToggle').onclick=()=>{
  if(watch!==null){localStorage.removeItem('liberateGps');stop();return}
  if(!connected||!originReady){status('Attendi il riferimento GPS del Centralinista.');return}
  if(!navigator.geolocation){status('GPS non disponibile in questo browser.');return}
  status('In attesa del permesso…');localStorage.setItem('liberateGps','1');
  watch=navigator.geolocation.watchPosition(p=>{
   const now=Date.now();if(now-lastSent<4000)return;
   if(act('GPS',{lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy})){lastSent=now;status('Posizione condivisa con il Centralinista')}
  },e=>{if(e.code===1)localStorage.removeItem('liberateGps');stop();status('GPS non disponibile · '+e.message)},{enableHighAccuracy:true,maximumAge:3000,timeout:15000});
  $('gpsToggle').textContent='Interrompi condivisione';
 };
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&watch!==null&&!window.LiberateNative)stop()});
 window.addEventListener('liberate:state',e=>{originReady=e.detail.state.game.origin_set||e.detail.state.game.phase==='LOBBY';connected=true;tokenInfo(e.detail.state);propInfo(e.detail.state);lastState=e.detail.state;
  // Dopo una riconnessione la condivisione riparte da sola.
  if(watch===null&&originReady&&!document.hidden&&e.detail.state.me.alive&&localStorage.getItem('liberateGps'))$('gpsToggle').click()});
setInterval(()=>drawPlayerMap(lastState),1200);
 window.addEventListener('liberate:tile',()=>requestAnimationFrame(()=>drawPlayerMap(lastState)));
 window.addEventListener('liberate:disconnected',()=>{connected=false;if(watch!==null)stop()});
}
if($('collectPropButton'))$('collectPropButton').onclick=()=>{
 const button=$('collectPropButton');if(!button.dataset.prop)return;
 if(act('COLLECT_PROP',{id:button.dataset.prop}))$('propStatus').textContent='Prop raccolto. Monete aggiunte al conto della partita.';
};
let processedPhoto='';
if($('photoInput'))$('photoInput').onchange=async()=>{
 const file=$('photoInput').files?.[0];processedPhoto='';$('sendPhoto').disabled=!file;
 if(!file){$('photoPreview').hidden=true;return}
 try{
  const bitmap=await createImageBitmap(file),scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d');ctx.filter='sepia(.28) contrast(1.2) saturate(.72) brightness(.92)';ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);for(let i=0;i<pixels.data.length;i+=4){const grain=(Math.random()-.5)*18;pixels.data[i]+=grain;pixels.data[i+1]+=grain;pixels.data[i+2]+=grain}ctx.putImageData(pixels,0,0);
  processedPhoto=canvas.toDataURL('image/jpeg',.68);$('photoPreview').src=processedPhoto;$('photoPreview').hidden=false;$('sendPhoto').disabled=false;$('photoResult').textContent='Filtro analogico applicato. Puoi inviare la foto.';
 }catch(e){$('photoResult').textContent='Impossibile elaborare questa immagine.';$('sendPhoto').disabled=true}
};
if($('photoProof'))$('photoProof').onsubmit=async e=>{
 e.preventDefault();if(!processedPhoto)return;
 const button=$('sendPhoto');button.disabled=true;$('photoResult').textContent='Invio foto-prova…';
 try{const r=await fetch('/photos',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sessionStorage.getItem('liberateToken')},body:JSON.stringify({key:crypto.randomUUID(),data:processedPhoto,shrunk:await window.shrinkPeople?.(processedPhoto)})});const result=await r.json();if(!r.ok)throw Error(result.error||'Invio non riuscito.');$('photoResult').textContent='Foto inviata al Centralinista · +'+(result.coins||0)+' monete';$('photoProof').reset();$('photoPreview').hidden=true;processedPhoto=''}
 catch(err){$('photoResult').textContent=err.message||'Invio non riuscito.';button.disabled=false}
};
if($('fieldEvidence'))$('fieldEvidence').onsubmit=e=>{
 e.preventDefault();
 if(act('ADD_EVIDENCE',{title:$('fieldTitle').value,description:$('fieldDescription').value,category:$('fieldCategory').value})){
  $('fieldEvidence').reset();$('fieldResult').textContent='Segnalazione inviata al Centralinista.';
 }
};
if($('renameForm'))$('renameForm').onsubmit=e=>{
 e.preventDefault();if(act('SET_NAME',{name:$('newName').value})){$('newName').value='';$('nameResult').textContent='Richiesta inviata.'}
};

// Avviso di uscita dall'area di gioco.
let outBar=null,wasOut=false;
window.addEventListener('liberate:state',e=>{
 const me=e.detail.state.me,out=me.alive&&(me.out_left!=null||me.warning);
 if(!out){outBar?.remove();outBar=null;wasOut=false;return}
 if(!outBar){outBar=document.createElement('div');outBar.setAttribute('role','alert');outBar.style.cssText='position:fixed;left:0;right:0;top:0;z-index:90;padding:calc(14px + env(safe-area-inset-top)) 16px 14px;background:#a40f1f;color:#fff;font:700 18px system-ui;text-align:center';document.body.append(outBar)}
 outBar.textContent=me.warning?'ENTITÀ VICINA: spostati subito!':'GPS assente o fuori area. Rimedia entro '+me.out_left+' s o verrai eliminato.';
 if(!wasOut){wasOut=true;navigator.vibrate?.([400,150,400])}
});

// BLE (solo app Android) e arrivo dell'Impostore in Last Man Standing.
let target=null,killBtn,arriveBtn;
const button=(text,onclick)=>{const b=Object.assign(document.createElement('button'),{textContent:text,hidden:true,onclick});$('shadowPanel').append(b);return b};
if($('shadowPanel')){
 killBtn=button('Elimina bersaglio vicino',()=>target&&act('BLE_CONFIRM',{token:target.token,rssi:target.rssi,ageMs:0,foreground:true}));
 arriveBtn=button('Confermo: sono alla base',()=>act('ARRIVE'));
 window.onBle=(token,rssi)=>{target=token?{token,rssi}:null;killBtn.hidden=!target};
 window.addEventListener('liberate:state',e=>{const {me,game}=e.detail.state,imp=me.role==='impostor'&&!!me.alive;
  arriveBtn.hidden=!(imp&&game.phase==='LAST_MAN_STANDING');
  window.LiberateNative?.ble?.(me.alive&&game.phase!=='LOBBY'?me.ble_token:'',imp);
 });
}

// Avvisi sul telefono: mostro vicino e prop vicino.
const alertBar=(color,bottom)=>{const b=document.createElement('div');b.setAttribute('role','alert');b.hidden=true;b.style.cssText=`position:fixed;left:8px;right:8px;bottom:${bottom}px;z-index:95;padding:14px;text-align:center;font-weight:700;border-radius:8px;color:#fff;background:${color}`;document.body.append(b);return b};
const monsterBar=alertBar('#b3121f',70),propBar=alertBar('#8a5a12',128);let monsterTimer=null;
window.addEventListener('liberate:state',e=>{const s=e.detail.state,me=s.me;
 monsterBar.hidden=!s.monster_near;monsterBar.textContent='⚠ MOSTRO VICINO ⚠ MOSTRO VICINO';
 if(s.monster_near&&!monsterTimer){const buzz=()=>navigator.vibrate?.([300,100,300,100,300]);buzz();monsterTimer=setInterval(buzz,2000)}
 if(!s.monster_near){clearInterval(monsterTimer);monsterTimer=null}
 const d=me.alive&&Math.min(...(s.props_nearby||[]).map(p=>Math.hypot(p.x-me.x,p.y-me.y)));
 propBar.hidden=!(d<=30);if(d<=30)propBar.textContent='📡 PROP VICINO · '+Math.round(d)+' m'+(d<=8?' · premi «Raccogli prop»':'');
});
