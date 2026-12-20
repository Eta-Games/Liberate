const $=id=>document.getElementById(id);
let watch=null,lastSent=0,originReady=false,connected=false;
const act=(type,payload={})=>window.liberateAction?.(type,payload);
function status(text){if($('gpsStatus'))$('gpsStatus').textContent=text}
function stop(){
 if(watch!==null){navigator.geolocation.clearWatch(watch);watch=null;lastSent=0;act('GPS_STOP')}
 if($('gpsToggle'))$('gpsToggle').textContent='Condividi posizione';
 status('Condivisione disattivata');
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
 window.addEventListener('liberate:state',e=>{originReady=e.detail.state.game.origin_set;connected=true;tokenInfo(e.detail.state)});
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
