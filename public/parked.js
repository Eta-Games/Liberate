let box;
window.addEventListener('liberate:state',e=>{
 const {game,me}=e.detail.state;
 if(!me.is_admin||game.phase==='LOBBY'){box?.remove();box=null;return}
 const gps=document.getElementById('gpsToggle');
 if(gps.textContent==='Interrompi condivisione')gps.click();
 if(box)return;
 box=Object.assign(document.createElement('div'),{textContent:'Il Centralinista sei tu: continua dal PC. Lascia aperta questa pagina: se passi il ruolo torni a giocare da qui.'});
 box.style.cssText='position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;background:#0b0b0e;color:#eee;text-align:center;padding:24px;font-size:24px';
 document.body.append(box);
 navigator.wakeLock?.request('screen').catch(()=>{});
});
