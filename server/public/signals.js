import {unlockVoice,startVoice,stopVoice,playVoice} from './relay.js';
const $=id=>document.getElementById(id);
let iceServers=[],socket,session,online=[],call,pc,stream,ice=[],muted=false,glitchState=null,lastRoster='',samples=[],pingTimer;
let retryTimer,retryCount=0,manualClose=false,rtcChain=Promise.resolve(),rtcTimer,restartAttempted=false;
const labels={SIGNAL_LOST:'Segnale perso',SIGNAL_RESTORED:'Segnale ripristinato',BRIEFING:'Briefing remoto',RETURN_BASE:'Rientro alla base',BRIEFING_REQUEST:'Richiesta briefing'};
const roleNames={centralinista:'Centralinista',explorer:'Esploratore',impostor:'Impostore',lobby_host:'Host PC'};
async function loadInvite(){
 if(!$('roomInfo'))return;
 try{
  const r=await fetch('/invite',{headers:{Authorization:'Bearer '+sessionStorage.getItem('liberateToken')},cache:'no-store'});
  if(!r.ok)return;const data=await r.json();
  const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  const bases=data.publicBase?[data.publicBase.replace(/\/$/,'')]:local&&data.addresses.length?
   data.addresses.map(ip=>location.protocol+'//'+ip+(location.port?':'+location.port:'')):[location.origin];
  const select=$('shareAddress');select.replaceChildren(...bases.map(b=>new Option(b,b)));select.hidden=bases.length<2;
  const update=()=>{$('roomLink').value=select.value+'/join/'+data.invite};select.onchange=update;update();
  $('roomInfo').hidden=false;
  $('copyRoom').onclick=async()=>{
   const input=$('roomLink');try{if(!navigator.clipboard)throw Error();await navigator.clipboard.writeText(input.value)}
   catch{input.focus();input.select();if(!document.execCommand('copy')){$('copyStatus').textContent='Seleziona e copia il link.';return}}
   $('copyStatus').textContent='Link copiato.';
  };
 }catch{}
}
loadInvite();
const nameOf=p=>p?.is_admin||p?.role==='lobby_host'?'Host PC':p?.name||p?.id?.split('-').at(-1)?.toUpperCase()||'Giocatore';
function log(text){const row=document.createElement('div');row.className='entry';const t=document.createElement('time');t.textContent=new Date().toLocaleTimeString('it-IT');const s=document.createElement('span');s.textContent=text;row.append(t,s);$('events').prepend(row);while($('events').children.length>100)$('events').lastChild.remove()}
function send(data){if(socket?.readyState===WebSocket.OPEN){socket.send(JSON.stringify(data));return true}return false}
window.liberateBinary=data=>{if(socket?.readyState===1)socket.send(data)};
window.liberateSend=send;window.liberateIce=()=>iceServers;
function connection(on){$('dot').classList.toggle('on',on);$('status').textContent=on?'Connesso':'Disconnesso';$('disconnect').hidden=!on;$('token').disabled=on;$('login').querySelector('button').hidden=on;refreshControls()}
function refreshControls(){
 const ready=socket?.readyState===WebSocket.OPEN&&!!session;
 const canOperate=!!session&&(session.me.is_admin||session.me.alive);
 document.querySelectorAll('[data-game]').forEach(b=>{
  b.disabled=!ready||!canOperate;
  if(ready&&b.dataset.game==='ADVANCE')b.disabled=!canOperate||!['ACT1','ACT2'].includes(session.game.phase);
  if(ready&&b.dataset.game==='VOTE')b.disabled=!canOperate||!['ACT3','LAST_MAN_STANDING'].includes(session.game.phase)||!$('entityVote')?.value;
  if(ready&&b.dataset.game==='REQUEST_CHECKIN')b.disabled=!session.me.alive||session.me.inside_base===1||session.me.pending===1;
  if(ready&&b.dataset.game==='LEAVE_BASE')b.disabled=!session.me.alive||session.me.inside_base!==1;
 });
 if($('pass'))$('pass').disabled=!ready||!canOperate||!$('handoff').value;
 if($('buy')){const costs={'PING-SCAN':3,SQUELCH:2,'LOCK-RELAY':4,'DEAD-DROP':3,'DARK-OPTIC':4,'PATCH-LINK':3};$('buy').disabled=!ready||!canOperate||session.game.wallet<costs[$('shopItem').value]}
 if($('shadowBuy')){const costs={'GHOST-FRAME':2,'NOISE-BLEED':1,'DROP-CALL':2,DELAY:1,'BREACH-NUDGE':3};$('shadowBuy').disabled=!ready||!session.me.alive||session.me.role!=='impostor'||session.game.shadow_wallet<costs[$('shadowItem').value]}
 if($('callOperator'))$('callOperator').disabled=!ready||!session.me.alive||!!call;
 if($('requestBriefing'))$('requestBriefing').disabled=!ready||!session.me.alive||briefingCooldown;
}
function drawRoster(){
 if(!session)return;
 const key=JSON.stringify([session.me.id,session.me.role,session.players.map(p=>[p.id,p.name,p.role,p.alive,p.inside_base,p.pending]),online,!!call]);
 if(key===lastRoster)return;lastRoster=key;
 $('players').className='';$('players').replaceChildren();$('online').textContent=session.players.filter(p=>online.includes(p.id)).length;$('count').textContent=session.players.length;
 if(!session.players.length){$('players').className='empty';$('players').textContent='Nessun telefono collegato. Copia il link d’invito dalla lobby e aprilo sui dispositivi dei giocatori.';return}
 for(const p of session.players){
  const row=document.createElement('div');row.className='player';
  const identity=document.createElement('div');identity.className='identity';
  const avatar=document.createElement('div');avatar.className='avatar';avatar.textContent=nameOf(p).slice(0,3);
  const desc=document.createElement('div'),title=document.createElement('b'),sub=document.createElement('small');
  title.textContent=nameOf(p)+(p.id===session.me.id?' · Tu':'');
  const connected=online.includes(p.id);sub.className=connected?'online':'offline';
  const role=session.game.phase==='LOBBY'?'In lobby':roleNames[p.role]||'Giocatore';
  sub.textContent=(connected?'● Online':'○ Offline')+' · '+role+(session.game.phase!=='LOBBY'&&!p.alive?' · Eliminato':'');
  desc.append(title,sub);identity.append(avatar,desc);row.append(identity);
  if(session.game.phase==='LOBBY'&&session.me.is_admin&&p.id!==session.me.id){
   const actions=document.createElement('div');actions.className='actions';
   const ban=document.createElement('button');ban.textContent='Banna';ban.className='danger';
   ban.onclick=()=>{if(confirm('Bannare '+nameOf(p)+' dalla lobby? Non potrà rientrare con questo accesso.'))gameAction('BAN_PLAYER',{target:p.id})};
   actions.append(ban);row.append(actions);
  }else if((session.me.role==='centralinista'||session.me.is_admin)&&session.game.phase!=='LOBBY'&&p.id!==session.me.id){
   const actions=document.createElement('div');actions.className='actions';
   const select=document.createElement('select');select.setAttribute('aria-label','Tipo di segnale');
   for(const [k,v] of Object.entries(labels))if(k!=='BRIEFING_REQUEST')select.add(new Option(v,k));
   const signal=document.createElement('button');signal.textContent='Invia';signal.disabled=!connected;signal.onclick=()=>send({type:'notice',target:p.id,signal:select.value});
   const button=document.createElement('button');button.textContent='Chiama';button.className='primary';button.disabled=!connected||!!call;button.onclick=()=>startCall(p.id);
   actions.append(select,signal,button);row.append(actions);
   if(p.alive){
    if(p.pending){const approve=document.createElement('button');approve.textContent='Approva check-in';approve.onclick=()=>gameAction('APPROVE_CHECKIN',{target:p.id});actions.append(approve)}
    if(p.inside_base){const pass=document.createElement('button');pass.textContent='Passa ruolo';pass.onclick=()=>{if(confirm('Passare il ruolo di Centralinista a '+nameOf(p)+'?'))gameAction('HANDOFF',{target:p.id})};actions.append(pass)}
   }
  }
  $('players').append(row);
 }
}
function refreshCall(){
 window.LiberateNative?.setCallOverlay(!!call);
 $('callbox').hidden=!call;$('voice').textContent=call?'Occupato':'Libero';
 $('voiceDetail').textContent=call?call.state:'Nessuna chiamata';
 if(call){$('calltitle').textContent=call.incoming?call.name+' ti sta chiamando':'Chiamata · '+call.name;$('callstate').textContent=call.state;
  $('accept').hidden=!call.incoming;$('mute').hidden=call.incoming||!stream;$('hang').textContent=call.incoming?'Rifiuta':'Chiudi';}
 lastRoster='';drawRoster();
}
async function microphone(){
 unlockVoice();
 if(!navigator.mediaDevices?.getUserMedia)throw Error('Microfono disponibile su HTTPS o localhost');
 return navigator.mediaDevices.getUserMedia({audio:true,video:false});
}
async function startCall(id=null){
 if(call)return;
 const name=id?nameOf(session?.players.find(p=>p.id===id)):'Centralinista';
 call={name,state:'Preparazione microfono',incoming:false};refreshCall();
 try{const s=await microphone();if(!call){s.getTracks().forEach(t=>t.stop());return}stream=s;
  if(!send({type:'call_start',...(id?{target:id}:{})}))throw Error('Connessione assente');
 }catch(e){log('Chiamata non avviata · '+e.message);cleanup()}
}
function cleanup(){
 stopVoice();
 clearTimeout(rtcTimer);restartAttempted=false;rtcChain=Promise.resolve();
 if(pc){pc.onicecandidate=null;pc.onconnectionstatechange=null;pc.close();pc=null}
 stream?.getTracks().forEach(t=>t.stop());stream=null;ice=[];muted=false;glitchState=null;$('remote').srcObject=null;$('remote').controls=false;$('remote').muted=false;$('mute').textContent='Muta audio';call=null;refreshCall();
}
function peer(){
 if(pc)return pc;
 const p=new RTCPeerConnection({iceServers});pc=p;
 stream?.getTracks().forEach(t=>p.addTrack(t,stream));
 p.onicecandidate=e=>{if(e.candidate&&call?.id)send({type:'rtc',id:call.id,data:{kind:'ice',candidate:e.candidate.toJSON()}})};
 p.ontrack=e=>{$('remote').srcObject=e.streams[0]||new MediaStream([e.track]);$('remote').play().catch(()=>$('remote').controls=true)};
 p.onconnectionstatechange=()=>{
  if(!call||p!==pc)return;
  if(p.connectionState==='connected'){clearTimeout(rtcTimer);call.state='Voce connessa';refreshCall();return}
  if(['disconnected','failed'].includes(p.connectionState)){
   call.state='Riconnessione voce';refreshCall();clearTimeout(rtcTimer);
   rtcTimer=setTimeout(()=>recoverVoice(p),p.connectionState==='failed'?1000:10000);
  }
 };
 return p;
}
async function recoverVoice(p){
 if(p!==pc||!call)return;
 if(p.connectionState==='connected')return;
 if((session?.me.role==='centralinista'||session?.me.is_admin||call.patch&&call.offerer)&&!restartAttempted&&socket?.readyState===WebSocket.OPEN){
  restartAttempted=true;
  try{const offer=await p.createOffer({iceRestart:true});await p.setLocalDescription(offer);
   send({type:'rtc',id:call.id,data:{kind:'offer',description:p.localDescription}});
   rtcTimer=setTimeout(()=>recoverVoice(p),25000);return;
  }catch(e){log('Riconnessione voce in corso')}
 }
 if(p.connectionState!=='connected'){if(call?.id)send({type:'call_end',id:call.id});log('Canale voce non recuperabile');cleanup()}
}
async function rtc(data){
 const p=peer();
 if(data.kind==='ice'){
  if(!p.remoteDescription)ice.push(data.candidate);else await p.addIceCandidate(data.candidate);return;
 }
 await p.setRemoteDescription(data.description);
 for(const candidate of ice)await p.addIceCandidate(candidate);ice=[];
 if(data.kind==='offer'){const answer=await p.createAnswer();await p.setLocalDescription(answer);send({type:'rtc',id:call.id,data:{kind:'answer',description:p.localDescription}})}
}
// Su telefono il registro eventi è nascosto dietro la chiamata: l’errore va scritto nel riquadro.
function micProblem(e){
 if(!window.isSecureContext)return 'Microfono bloccato: apri il gioco con l’indirizzo https://';
 if(e.name==='NotAllowedError'||e.name==='SecurityError')return 'Microfono negato: consentilo nelle impostazioni del telefono per questa app o questo sito, poi tocca di nuovo Accetta.';
 if(e.name==='NotReadableError')return 'Microfono occupato o non avviabile: chiudi le altre app che lo usano e tocca di nuovo Accetta.';
 if(e.name==='NotFoundError')return 'Nessun microfono trovato.';
 return 'Microfono non disponibile: '+e.message;
}
$('accept').onclick=async()=>{
 if(!call?.incoming||$('accept').disabled)return;const id=call.id;
 $('accept').disabled=true;call.state='Attivo il microfono…';refreshCall();
 try{const s=await microphone();if(call?.id!==id){s.getTracks().forEach(t=>t.stop());return}stream=s;call.incoming=false;call.state='Connessione voce';peer();send({type:'call_accept',id});refreshCall()}
 catch(e){const text=micProblem(e);log(text);if(call?.id===id){call.state=text;refreshCall()}}
 finally{$('accept').disabled=false}
};
$('hang').onclick=()=>{if(call?.id)send({type:'call_end',id:call.id});cleanup();log('Chiamata chiusa')};
$('mute').onclick=()=>{muted=!muted;stream?.getAudioTracks().forEach(t=>t.enabled=!muted);$('remote').muted=muted;$('mute').textContent=muted?'Riattiva audio':'Muta audio'};
let gameKey='';
function renderGame(){
 if(!session)return;
 if($('phase'))$('phase').textContent=session.game.phase;
 const phoneLobby=$('phoneLobby'),mobileLobby=!!phoneLobby&&matchMedia('(max-width: 680px)').matches&&session.game.phase==='LOBBY'&&!session.me.is_admin;
 if(phoneLobby){phoneLobby.hidden=!mobileLobby;document.body.classList.toggle('phone-pre-lobby',mobileLobby)}
 if(mobileLobby){
  const phonePlayers=session.players.filter(p=>!p.is_admin),onlinePhones=phonePlayers.filter(p=>online.includes(p.id)).length;
  $('phoneLobbyCount').textContent=onlinePhones+' / 3 online · '+phonePlayers.length+' iscritti';
  $('phoneLobbyStatus').textContent=!session.game.origin_set?'In attesa di una posizione GPS affidabile.':onlinePhones<3?'In attesa di altri telefoni ('+onlinePhones+'/3 online).':'Lobby pronta: l’host PC può avviare il round.';
  const list=$('phoneLobbyPlayers');list.replaceChildren();
  for(const p of phonePlayers){const row=document.createElement('div');row.className='phone-lobby-row';const name=document.createElement('b'),state=document.createElement('small');name.textContent=(p.name||'Giocatore')+(p.id===session.me.id?' · Tu':'');const isOnline=online.includes(p.id);state.className=isOnline?'online':'offline';state.textContent=isOnline?'● Online':'○ Offline';row.append(name,state);list.append(row)}
 }
 if($('wallet'))$('wallet').textContent=session.game.wallet+' crediti';
 if($('entityVote')){const select=$('entityVote'),previous=select.value,ids=session.game.entity_catalog||[];select.replaceChildren(new Option('Scegli un’entità',''),...ids.map(id=>new Option(id,id)));if(ids.includes(previous))select.value=previous}
 if($('shadowPanel'))$('shadowPanel').hidden=session.me.role!=='impostor';
 if($('shadowWallet'))$('shadowWallet').textContent=(session.game.shadow_wallet??0)+' crediti';
 if($('photoProofPanel'))$('photoProofPanel').hidden=!!session.me.is_admin||session.me.role==='centralinista'||!session.me.alive;
 if($('leaveBasePhone'))$('leaveBasePhone').hidden=!session.me.alive||!session.me.inside_base;
 if($('checkinPhone'))$('checkinPhone').hidden=!session.me.alive||!!session.me.inside_base;
 if($('playerStatus'))$('playerStatus').textContent=(session.me.alive?'In gioco':'Eliminato')+' · '+(session.me.inside_base?'Dentro la base':'Fuori base');
 const key=JSON.stringify(session.players.map(p=>[p.id,p.role,p.pending,p.inside_base,p.alive]));
 if(key===gameKey){refreshControls();return}gameKey=key;
 if($('handoff')){
  $('handoff').replaceChildren();$('checkins').replaceChildren();
  for(const p of session.players){
   if(p.inside_base&&p.alive)$('handoff').add(new Option(nameOf(p),p.id));
   if(p.pending){const b=document.createElement('button');b.textContent='Approva '+nameOf(p);b.className='primary';b.disabled=!online.includes(session.me.id);b.onclick=()=>gameAction('APPROVE_CHECKIN',{target:p.id});$('checkins').append(b)}
  }
 }
}
function drawPatch(info){
 if(!$('patchPanel'))return;$('patchPanel').hidden=!info;if(!info)return;
 const players=session.players.filter(p=>p.alive&&p.id!==session.me.id&&online.includes(p.id));
 for(const id of ['patchA','patchB']){const sel=$(id),key=JSON.stringify(players.map(p=>[p.id,p.name]));
  if(sel.dataset.key===key)continue;const old=sel.value;sel.dataset.key=key;
  sel.replaceChildren(...players.map(p=>new Option(nameOf(p),p.id)));
  if(players.some(p=>p.id===old))sel.value=old;else if(id==='patchB'&&players[1])sel.value=players[1].id;}
 const c=info.call;
 $('patchInfo').textContent=c?c.names.join(' ↔ ')+(c.live?' · in linea':' · squilla'):'PATCH-LINK disponibili: '+info.links+(info.busy?' · linea occupata':'');
 $('patchStart').disabled=info.busy||!info.links||$('patchA').value===$('patchB').value;
 $('patchEnd').hidden=!c;$('patchEnd').onclick=()=>send({type:'call_end',id:c.id});
}
if($('patchStart'))$('patchStart').onclick=()=>send({type:'call_patch',a:$('patchA').value,b:$('patchB').value});
async function handle(m){
 if(m.type==='remote'){window.onRemote?.(m);return}
 if(m.type?.startsWith('tap_')){window.onTap?.(m);return}
 if(m.type?.startsWith('group_')){await window.onGroup?.(m);return}
 if(m.type==='state'){
   session=m.state;online=m.online||[];if(m.iceServers)iceServers=m.iceServers;renderGame();drawPatch(m.patch);drawRoster();refreshControls();$('operatorName')&&($('operatorName').textContent=nameOf(session.me));if($('operatorRole'))$('operatorRole').textContent=session.me.is_admin?'Host PC':'Centralinista';window.dispatchEvent(new CustomEvent('liberate:state',{detail:{state:session,online}}));return}
 if(m.type==='gps_request'){answerGps();return}
 if(m.type==='gps_reply'){window.dispatchEvent(new CustomEvent('liberate:gps-reply',{detail:m}));return}
 if(m.type==='pong'){
  const ms=Math.max(0,Math.round(performance.now()-m.stamp));$('latency').textContent=ms+' ms';window.dispatchEvent(new CustomEvent('liberate:ping',{detail:{ms}}));samples.push(ms);if(samples.length>18)samples.shift();
  $('graph').replaceChildren(...samples.map(v=>{const b=document.createElement('i');b.style.height=Math.max(4,Math.min(28,v/4))+'px';return b}));return;
 }
 if(m.type==='ack'){log('Azione confermata');return}
 if(m.type==='notice'){
  if(m.signal==='BRIEFING_REQUEST')log('Briefing richiesto da '+(m.fromName||'Giocatore'));
  else log('Ricevuto · '+labels[m.signal]);
  return;
 }
 if(m.type==='call_whisper'&&call?.id===m.id){new Audio(m.sound||'/go-to-sleep.wav').play().catch(()=>{});return}
 if(m.type==='call_glitch'&&call?.id===m.id){
  if(!glitchState)glitchState={remoteMuted:$('remote').muted,tracks:(stream?.getAudioTracks()||[]).map(t=>[t,t.enabled])};
  $('remote').muted=true;for(const [track] of glitchState.tracks)track.enabled=false;call.state='Segnale perso';refreshCall();log('SIGNAL_LOST');return;
 }
 if(m.type==='call_restore'&&call?.id===m.id){
  if(glitchState){$('remote').muted=glitchState.remoteMuted;for(const [track,enabled] of glitchState.tracks)track.enabled=enabled;glitchState=null}
  call.state='Voce connessa';refreshCall();log('SIGNAL_RESTORED');return;
 }
 if(m.type==='notice_sent'){log('Inviato · '+labels[m.signal]);return}
 if(m.type==='call_resume'){
  if(!call||call.id!==m.id){send({type:'call_end',id:m.id});return}
  if(pc?.connectionState==='connected'){call.state='Voce connessa';refreshCall()}
  return;
 }
 if(m.type==='call_ringing'){if(call){call.id=m.id;call.state='Squilla';refreshCall()}return}
 if(m.type==='call_incoming'){call={id:m.id,name:m.fromName||'Centralinista',patch:!!m.patch,state:'Chiamata in arrivo',incoming:true};log('Chiamata in arrivo');refreshCall();return}
 if(m.type==='call_connected'){if(call&&m.relay){startVoice(stream);call.state='Voce connessa';refreshCall();return}if(call){call.state='Connessione voce';refreshCall()}return}
 if(m.type==='call_accepted'){
  if(!call||call.id!==m.id)return;call.state='Connessione voce';call.offerer=true;if(m.relay){startVoice(stream);call.state='Voce connessa';refreshCall();return}const p=peer();const offer=await p.createOffer();await p.setLocalDescription(offer);send({type:'rtc',id:m.id,data:{kind:'offer',description:p.localDescription}});refreshCall();return;
 }
 if(m.type==='rtc'&&call?.id===m.id){await rtc(m.data);return}
 if(m.type==='call_end'){if(call?.id===m.id){cleanup();log(m.reason)}return}
 if(m.type==='error'){log('Errore · '+m.error);if($('phoneFeedback'))$('phoneFeedback').textContent=m.error;if($('lobbyStatus'))$('lobbyStatus').textContent=m.error;if(call&&!call.id)cleanup()}
}
function linkProblem(text){
 let bar=$('linkProblem');
 if(!text){bar?.remove();return}
 if(!bar){bar=Object.assign(document.createElement('div'),{id:'linkProblem'});bar.style.cssText='position:fixed;left:8px;right:8px;bottom:8px;z-index:1500;padding:14px;background:#a40f1f;color:#fff;text-align:center;border-radius:8px';document.body.append(bar)}
 bar.textContent=text;
}
function watchSocket(s){
 let got=false;
 s.addEventListener('message',()=>got=true,{once:true});
 setTimeout(()=>{if(!got&&s===socket&&s.readyState<2)s.close(4001)},8000);
}
function connectSession(token){
 clearTimeout(retryTimer);manualClose=false;
 if(socket&&socket.readyState===WebSocket.OPEN)socket.close(1000);
 socket=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/ws');socket.binaryType='arraybuffer';const s=socket;
 watchSocket(s);
 s.onopen=()=>s.send(JSON.stringify({token}));
 s.onmessage=e=>{
  if(s!==socket)return;
  lastMessage=Date.now();linkProblem('');if(typeof e.data!=='string')return playVoice(e.data);const m=JSON.parse(e.data);
  if(m.type==='state'){
   if(!retryCount&&!session)log('Sessione connessa');
   if(retryCount)log('Connessione ripristinata');
   retryCount=0;connection(true);$('token').value='';
   clearInterval(pingTimer);pingTimer=setInterval(()=>send({type:'ping',stamp:performance.now()}),4000);
  }
  rtcChain=rtcChain.then(()=>handle(m)).catch(err=>log('Errore voce · '+err.message));
 };
 s.onclose=e=>{
  if(s===socket&&!manualClose&&e.code!==1000)linkProblem('Collegamento con il PC non riuscito (codice '+e.code+(e.reason?' · '+e.reason:'')+'). Riprovo…');
  if(e.reason.startsWith('GPS'))window.liberateKicked?.(e.reason);
  if(s!==socket)return;clearInterval(pingTimer);connection(false);window.dispatchEvent(new Event('liberate:disconnected'));
  if(!manualClose&&![1000,1008].includes(e.code)){
   retryCount++;$('status').textContent='Riconnessione…';if(call){call.state='Riconnessione rete';refreshCall()}
   retryTimer=setTimeout(()=>connectSession(token),Math.min(5000,700*2**Math.min(retryCount-1,3)));return;
  }
  session=null;online=[];lastRoster='';cleanup();$('online').textContent='—';$('latency').textContent='—';$('graph').replaceChildren();$('count').textContent='0';$('players').className='empty';$('players').textContent='Collega una sessione per vedere i giocatori.';log('Sessione disconnessa');
 };
 s.onerror=()=>{};
}
let lastMessage=0;
const native=location.search.includes('native=1');
function forget(token){sessionStorage.removeItem('liberateToken');if(localStorage.getItem('liberateToken')===token)localStorage.removeItem('liberateToken')}
window.liberateStreams=()=>({mic:stream,remote:$('remote').srcObject});
document.addEventListener('visibilitychange',()=>{const t=sessionStorage.getItem('liberateToken');if(!document.hidden&&t&&socket&&Date.now()-lastMessage>5000)connectSession(t)});
window.startSession=async token=>{
 try{
  const r=await fetch('/session',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  if(r.status===401){forget(token);location.replace('/login');return}
  if(!r.ok)throw Error('Sessione non valida');
  sessionStorage.setItem('liberateToken',token);if(!native)localStorage.setItem('liberateToken',token);connectSession(token);
 }catch(e){
  // Rete assente: il token resta valido, si riprova.
  linkProblem('Il server non risponde ('+e.message+'). Riprovo…');
  log('Connessione non disponibile, riprovo…');retryTimer=setTimeout(()=>window.startSession(token),3000);
 }
};
$('login').onsubmit=e=>{e.preventDefault();window.startSession($('token').value.trim())};
$('logout').onclick=()=>{forget(sessionStorage.getItem('liberateToken'));manualClose=true;clearTimeout(retryTimer);if(socket)socket.close(1000);location.replace('/login')};
const saved=sessionStorage.getItem('liberateToken')||(native?null:localStorage.getItem('liberateToken'));
if(saved)window.startSession(saved);else if(!location.search.includes('native=1'))location.replace('/login');
function actionKey(){return crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')}
function gameAction(action,payload={}){if(!send({type:'action',key:actionKey(),action,payload})){log('Azione non inviata · connessione assente');return false}return true}
document.querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>gameAction(b.dataset.game,b.dataset.game==='VOTE'?{entity:$('entityVote')?.value}:{ }));
if($('entityVote'))$('entityVote').onchange=refreshControls;
if($('handoff'))$('handoff').onchange=refreshControls;
if($('pass'))$('pass').onclick=()=>gameAction('HANDOFF',{target:$('handoff').value});
if($('shopItem'))$('shopItem').onchange=refreshControls;
if($('shadowItem'))$('shadowItem').onchange=refreshControls;
$('disconnect').onclick=()=>{manualClose=true;clearTimeout(retryTimer);socket?.close(1000)};
$('clear').onclick=()=>$('events').replaceChildren();

if($('buy'))$('buy').onclick=()=>gameAction('BUY',{item:$('shopItem').value});
if($('shadowBuy'))$('shadowBuy').onclick=()=>gameAction('SHADOW',{item:$('shadowItem').value});

let briefingCooldown=false;
if($('callOperator'))$('callOperator').onclick=()=>startCall();
if($('requestBriefing'))$('requestBriefing').onclick=()=>{
 if(!send({type:'briefing_request'})){$('phoneFeedback').textContent='Connessione assente. Riprova.';return}
 briefingCooldown=true;$('phoneFeedback').textContent='Richiesta di briefing inviata a tutti i giocatori.';refreshControls();
 setTimeout(()=>{briefingCooldown=false;refreshControls()},15000);
};

window.liberateAction=gameAction;
window.liberateSend=message=>{if(socket?.readyState!==1)return false;send(message);return true};
function answerGps(){
 const fail=error=>window.liberateSend({type:'gps_reply',ok:false,error});
 if(!navigator.geolocation)return fail('GPS non disponibile');
 navigator.geolocation.getCurrentPosition(({coords})=>{
  gameAction('GPS',{lat:coords.latitude,lon:coords.longitude,accuracy:coords.accuracy});
  window.liberateSend({type:'gps_reply',ok:true,accuracy:coords.accuracy});
 },e=>fail(e.code===1?'permesso negato':'tempo scaduto'),{enableHighAccuracy:true,timeout:15000,maximumAge:60000});
}
window.liberateSend=send;window.liberateStream=()=>stream;window.liberateIce=()=>iceServers;
window.liberateCall=id=>{if(session?.me.role==='centralinista'||session?.me.is_admin)startCall(id)};
if($('quickLogout'))$('quickLogout').onclick=()=>$('logout').click();
