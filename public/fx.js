// Transizioni a tutto schermo ai cambi di fase.
const PHASES={ACT1:['ATTO I','Il segnale si è acceso'],ACT2:['ATTO II','Qualcuno sta ascoltando'],ACT3:['ATTO III','Date un nome all’entità'],
LAST_MAN_STANDING:['ULTIMO RIMASTO','Hai 60 secondi per votare'],VICTORY_TEAM:['LIBERATI','L’entità è stata riconosciuta'],
GAME_OVER_CENTRALINISTA:['LINEA MORTA','Il Centralinista non risponde più'],GAME_OVER_IMPOSTOR:['NON ERA DEI VOSTRI','Vince l’impostore'],
GAME_OVER_WRONG_ENTITY:['NOME SBAGLIATO','L’entità resta con voi'],
GAME_OVER_PARTIAL:['VITTORIA A METÀ','Entità riconosciuta, ma l’impostore era tra voi'],
GAME_OVER_ENTITY:['PRESI TUTTI','Non avete trovato nessun prop'],GAME_OVER_VOTE:['TEMPO SCADUTO','Nessuno ha votato']};
let last=null,timer;
window.addEventListener('liberate:state',e=>{
 const phase=e.detail.state.game.phase,changed=last!==null&&phase!==last;last=phase;
 if(!changed||!PHASES[phase])return;
 document.getElementById('fx')?.remove();clearTimeout(timer);
 const el=document.createElement('div'),title=document.createElement('b'),text=document.createElement('span');
 el.id='fx';el.setAttribute('role','status');if(phase==='VICTORY_TEAM')el.className='win';
 [title.textContent,text.textContent]=PHASES[phase];el.append(title,text);document.body.append(el);
 timer=setTimeout(()=>el.remove(),2900);navigator.vibrate?.([120,60,250]);
});
