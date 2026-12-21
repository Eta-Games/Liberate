const MAX_ACCURACY_M=25;
const status=text=>{const el=document.getElementById('originStatus');if(el)el.textContent=text};
window.liberatePcPosition=()=>{
 if(!navigator.geolocation){status('Geolocalizzazione non disponibile: la base sarà presa dai telefoni.');return}
 navigator.geolocation.getCurrentPosition(({coords})=>{
  if(coords.accuracy>MAX_ACCURACY_M){status('Posizione del PC non attendibile (±'+Math.round(coords.accuracy)+' m): la base sarà presa dai telefoni.');return}
  window.liberateAction?.('SET_ORIGIN',{lat:coords.latitude,lon:coords.longitude,accuracy:coords.accuracy});
 },()=>status('Posizione del PC non disponibile: la base sarà presa dai telefoni.'),{enableHighAccuracy:true,timeout:15000});
};
let tried=false;
window.addEventListener('liberate:state',e=>{
 const {game,me}=e.detail.state;
 if(tried||!me.is_admin||game.phase!=='LOBBY'||game.origin_set)return;
 tried=true;
 window.liberatePcPosition();
});
