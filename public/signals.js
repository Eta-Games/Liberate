const $=id=>document.getElementById(id);
let iceServers=[],socket,session,online=[],call,pc,stream,ice=[],muted=false,lastRoster='',samples=[],pingTimer;
const labels={SIGNAL_LOST:'Segnale perso',SIGNAL_RESTORED:'Segnale ripristinato',BRIEFING:'Briefing remoto',RETURN_BASE:'Rientro alla base'};
const roleNames={host:'Centralinista',explorer:'Esploratore',impostor:'Impostore'};
const roomCode=sessionStorage.getItem('liberateRoomCode');
if(roomCode&&$('roomInfo')){$('roomInfo').hidden=false;$('roomCodeDisplay').textContent=roomCode;$('copyRoom').onclick=()=>navigator.clipboard?.writeText(roomCode)}
const nameOf=p=>p?.id?.split('-').at(-1)?.toUpperCase()||'Giocatore';
function log(text){const row=document.createElement('div');row.className='entry';const t=document.createElement('time');t.textContent=new Date().toLocaleTimeString('it-IT');const s=document.createElement('span');s.textContent=text;row.append(t,s);$('events').prepend(row);while($('events').children.length>100)$('events').lastChild.remove()}
function send(data){if(socket?.readyState===WebSocket.OPEN){socket.send(JSON.stringify(data));return true}return false}
function connection(on){$('dot').classList.toggle('on',on);$('status').textContent=on?'Connesso':'Disconnesso';$('disconnect').hidden=!on;$('token').disabled=on;$('login').querySelector('button').hidden=on;refreshControls()}
function refreshControls(){
 const ready=socket?.readyState===WebSocket.OPEN&&!!session;
 document.querySelectorAll('[data-game]').forEach(b=>{
  b.disabled=!ready||!session.me.alive;
  if(ready&&b.dataset.game==='ADVANCE')b.disabled=!session.me.alive||!['ACT1','ACT2'].includes(session.game.phase);
  if(ready&&b.dataset.game==='VOTE')b.disabled=!session.me.alive||session.game.phase!=='LAST_MAN_STANDING';
  if(ready&&b.dataset.game==='REQUEST_CHECKIN')b.disabled=!session.me.alive||session.me.inside_base===1||session.me.pending===1;
  if(ready&&b.dataset.game==='LEAVE_BASE')b.disabled=!session.me.alive||session.me.inside_base!==1;
 });
 if($('pass'))$('pass').disabled=!ready||!session.me.alive||!$('handoff').value;
 if($('buy')){const costs={'PING-SCAN':3,SQUELCH:2,'LOCK-RELAY':4,'DEAD-DROP':3,'DARK-OPTIC':4,'PATCH-LINK':3};$('buy').disabled=!ready||!session.me.alive||session.game.wallet<costs[$('shopItem').value]}
 if($('shadowBuy')){const costs={'GHOST-FRAME':2,'NOISE-BLEED':1,'DROP-CALL':2,DELAY:1,'BREACH-NUDGE':3};$('shadowBuy').disabled=!ready||!session.me.alive||session.me.role!=='impostor'||session.game.wallet<costs[$('shadowItem').value]}
}
function drawRoster(){
 if(!session)return;
 const key=JSON.stringify([session.me.id,session.me.role,session.players.map(p=>[p.id,p.role,p.alive,p.inside_base]),online]);
 if(key===lastRoster)return;lastRoster=key;
 $('players').className='';$('players').replaceChildren();$('online').textContent=online.length;$('count').textContent=session.players.length;
 for(const p of session.players){
  const row=document.createElement('div');row.className='player';
  const identity=document.createElement('div');identity.className='identity';
  const avatar=document.createElement('div');avatar.className='avatar';avatar.textContent=nameOf(p).slice(0,3);
  const desc=document.createElement('div'),title=document.createElement('b'),sub=document.createElement('small');
  title.textContent=nameOf(p)+(p.id===session.me.id?' · Tu':'');
  const connected=online.includes(p.id);sub.className=connected?'online':'offline';
  sub.textContent=(connected?'● Online':'○ Offline')+' · '+(roleNames[p.role]||'Giocatore')+(p.alive?'':' · Eliminato');
  desc.append(title,sub);identity.append(avatar,desc);row.append(identity);
  if(session.me.role==='host'&&p.id!==session.me.id){
   const actions=document.createElement('div');actions.className='actions';
   const select=document.createElement('select');select.setAttribute('aria-label','Tipo di segnale');
   for(const [k,v] of Object.entries(labels))select.add(new Option(v,k));
   const signal=document.createElement('button');signal.textContent='Invia';signal.disabled=!connected;signal.onclick=()=>send({type:'notice',target:p.id,signal:select.value});
   const button=document.createElement('button');button.textContent='Chiama';button.className='primary';button.disabled=!connected||!!call;button.onclick=()=>startCall(p.id);
   actions.append(select,signal,button);row.append(actions);
  }
  $('players').append(row);
 }
}
function refreshCall(){
 $('callbox').hidden=!call;$('voice').textContent=call?'Occupato':'Libero';
 $('voiceDetail').textContent=call?call.state:'Nessuna chiamata';
 if(call){$('calltitle').textContent='Chiamata · '+call.name;$('callstate').textContent=call.state;
  $('accept').hidden=!call.incoming;$('mute').hidden=call.incoming||!stream;$('hang').textContent=call.incoming?'Rifiuta':'Chiudi';}
 lastRoster='';drawRoster();
}
async function microphone(){
 if(!navigator.mediaDevices?.getUserMedia)throw Error('Microfono disponibile su HTTPS o localhost');
 return navigator.mediaDevices.getUserMedia({audio:true,video:false});
}
async function startCall(id){
 if(call)return;
 call={name:id.split('-').at(-1).toUpperCase(),state:'Preparazione microfono',incoming:false};refreshCall();
 try{const s=await microphone();if(!call){s.getTracks().forEach(t=>t.stop());return}stream=s;
  if(!send({type:'call_start',target:id}))throw Error('Connessione assente');
 }catch(e){log('Chiamata non avviata · '+e.message);cleanup()}
}
function cleanup(){
 if(pc){pc.onicecandidate=null;pc.close();pc=null}
 stream?.getTracks().forEach(t=>t.stop());stream=null;ice=[];muted=false;$('remote').srcObject=null;$('remote').controls=false;$('mute').textContent='Disattiva microfono';call=null;refreshCall();
}
function peer(){
 if(pc)return pc;
 const p=new RTCPeerConnection({iceServers});pc=p;
 stream?.getTracks().forEach(t=>p.addTrack(t,stream));
 p.onicecandidate=e=>{if(e.candidate&&call?.id)send({type:'rtc',id:call.id,data:{kind:'ice',candidate:e.candidate.toJSON()}})};
 p.ontrack=e=>{$('remote').srcObject=e.streams[0]||new MediaStream([e.track]);$('remote').play().catch(()=>$('remote').controls=true)};
 p.onconnectionstatechange=()=>{if(!call)return;if(p.connectionState==='connected'){call.state='Voce connessa';refreshCall();log('Canale voce connesso')}else if(p.connectionState==='failed'){log('Connessione voce fallita');send({type:'call_end',id:call.id});cleanup()}};
 return p;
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
$('accept').onclick=async()=>{
 if(!call?.incoming)return;const id=call.id;
 try{const s=await microphone();if(call?.id!==id){s.getTracks().forEach(t=>t.stop());return}stream=s;call.incoming=false;call.state='Connessione voce';peer();send({type:'call_accept',id});refreshCall()}
 catch(e){log('Microfono non disponibile · '+e.message)}
};
$('hang').onclick=()=>{if(call?.id)send({type:'call_end',id:call.id});cleanup();log('Chiamata chiusa')};
$('mute').onclick=()=>{muted=!muted;stream?.getAudioTracks().forEach(t=>t.enabled=!muted);$('mute').textContent=muted?'Attiva microfono':'Disattiva microfono'};
let gameKey='';
function renderGame(){
 if(!session)return;
 if($('phase'))$('phase').textContent=session.game.phase;
 if($('wallet'))$('wallet').textContent=session.game.wallet+' crediti';
 if($('shadowPanel'))$('shadowPanel').hidden=session.me.role!=='impostor';
 if($('playerStatus'))$('playerStatus').textContent=(session.me.alive?'In gioco':'Eliminato')+' · '+(session.me.inside_base?'Dentro la base':'Fuori base');
 const key=JSON.stringify(session.players.map(p=>[p.id,p.role,p.pending,p.inside_base,p.alive]));
 if(key===gameKey){refreshControls();return}gameKey=key;
 if($('handoff')){
  $('handoff').replaceChildren();$('checkins').replaceChildren();
  for(const p of session.players){
   if(p.role==='explorer'&&p.inside_base&&p.alive)$('handoff').add(new Option(nameOf(p),p.id));
   if(p.pending&&p.role==='explorer'){const b=document.createElement('button');b.textContent='Approva '+nameOf(p);b.className='primary';b.disabled=!online.includes(session.me.id);b.onclick=()=>gameAction('APPROVE_CHECKIN',{target:p.id});$('checkins').append(b)}
  }
 }
}
async function handle(m){
 if(m.type==='state'){
  const hostPage=location.pathname==='/central';
  if(hostPage!==(m.state.me.role==='host')){location.replace(m.state.me.role==='host'?'/central':'/player');return}
  session=m.state;online=m.online||[];if(m.iceServers)iceServers=m.iceServers;renderGame();drawRoster();refreshControls();return}
 if(m.type==='pong'){
  const ms=Math.max(0,Math.round(performance.now()-m.stamp));$('latency').textContent=ms+' ms';samples.push(ms);if(samples.length>18)samples.shift();
  $('graph').replaceChildren(...samples.map(v=>{const b=document.createElement('i');b.style.height=Math.max(4,Math.min(28,v/4))+'px';return b}));return;
 }
 if(m.type==='ack'){log('Azione confermata');return}
 if(m.type==='notice'){log('Ricevuto · '+labels[m.signal]);return}
 if(m.type==='notice_sent'){log('Inviato · '+labels[m.signal]);return}
 if(m.type==='call_ringing'){if(call){call.id=m.id;call.state='Squilla';refreshCall()}return}
 if(m.type==='call_incoming'){call={id:m.id,name:m.from.split('-').at(-1).toUpperCase(),state:'Chiamata in arrivo',incoming:true};log('Chiamata in arrivo');refreshCall();return}
 if(m.type==='call_connected'){if(call){call.state='Connessione voce';refreshCall()}return}
 if(m.type==='call_accepted'){
  if(!call||call.id!==m.id)return;call.state='Connessione voce';const p=peer();const offer=await p.createOffer();await p.setLocalDescription(offer);send({type:'rtc',id:m.id,data:{kind:'offer',description:p.localDescription}});refreshCall();return;
 }
 if(m.type==='rtc'&&call?.id===m.id){await rtc(m.data);return}
 if(m.type==='call_end'){if(call?.id===m.id){cleanup();log(m.reason)}return}
 if(m.type==='error'){log('Errore · '+m.error);if(call&&!call.id)cleanup()}
}
function connectSession(token){
 if(socket)socket.close();
 socket=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/ws');const s=socket;
 s.onopen=()=>s.send(JSON.stringify({token}));
 s.onmessage=e=>{if(s!==socket)return;const m=JSON.parse(e.data);if(m.type==='state'&&!session){connection(true);$('token').value='';log('Sessione connessa');clearInterval(pingTimer);pingTimer=setInterval(()=>send({type:'ping',stamp:performance.now()}),4000);send({type:'ping',stamp:performance.now()})}
  Promise.resolve(handle(m)).catch(err=>log('Errore voce · '+err.message));};
 s.onclose=()=>{if(s!==socket)return;clearInterval(pingTimer);session=null;online=[];lastRoster='';cleanup();connection(false);$('online').textContent='—';$('latency').textContent='—';$('graph').replaceChildren();$('count').textContent='0';$('players').className='empty';$('players').textContent='Collega una sessione per vedere i giocatori.';log('Sessione disconnessa')};
 s.onerror=()=>log('Errore di connessione');
}
window.startSession=async token=>{
 try{
  const r=await fetch('/session',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  if(!r.ok)throw Error('Sessione non valida');
  const state=await r.json();const expected=location.pathname==='/central'?'host':'player';
  if((expected==='host')!==(state.me.role==='host')){location.replace(state.me.role==='host'?'/central':'/player');return}
  sessionStorage.setItem('liberateToken',token);connectSession(token);
 }catch(e){sessionStorage.removeItem('liberateToken');log(e.message);if(!location.search.includes('native=1'))location.replace('/login')}
};
$('login').onsubmit=e=>{e.preventDefault();window.startSession($('token').value.trim())};
$('logout').onclick=()=>{sessionStorage.removeItem('liberateToken');if(socket)socket.close();location.replace('/login')};
const saved=sessionStorage.getItem('liberateToken');
if(saved)window.startSession(saved);else if(!location.search.includes('native=1'))location.replace('/login');
function gameAction(action,payload={}){if(!send({type:'action',key:crypto.randomUUID(),action,payload})){log('Azione non inviata · connessione assente');return false}return true}
document.querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>gameAction(b.dataset.game));
if($('handoff'))$('handoff').onchange=refreshControls;
if($('pass'))$('pass').onclick=()=>gameAction('HANDOFF',{target:$('handoff').value});
if($('shopItem'))$('shopItem').onchange=refreshControls;
if($('shadowItem'))$('shadowItem').onchange=refreshControls;
$('disconnect').onclick=()=>socket?.close();
$('clear').onclick=()=>$('events').replaceChildren();

if($('buy'))$('buy').onclick=()=>gameAction('BUY',{item:$('shopItem').value});
if($('shadowBuy'))$('shadowBuy').onclick=()=>gameAction('SHADOW',{item:$('shadowItem').value});
