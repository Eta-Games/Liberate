import {tickFlow,isGroup} from './flow.js';
import {groupSignal,syncGroup} from './conference.js';
import {initVision} from './vision.js';
import {startRegistry} from './registry.js';
import {takePhotoRequest} from './powerups.js';
import {loadStreets} from './streets.js';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {WebSocketServer,WebSocket} from 'ws';
import {openDB,seed,createRoom,joinRoom,authenticate,execute,snapshot} from './game.js';
import {initWorker,tick} from './worker.js';
import {createIce} from './ice.js';
import {isGodot,preferBrowser,godotPhoto,relay} from './godot.js';
import {fogNear} from './fog.js';
import {apparition,lookOf,gnomePhoto,entityOf} from './entities.js';
const db=openDB(process.env.DB_PATH||'game.sqlite');initWorker(db);
// Dopo un riavvio del server nessuno è collegato finché non si riconnette.
db.prepare('UPDATE players SET offline_since=? WHERE online_at IS NOT NULL AND is_admin=0').run(Date.now());
if(!db.prepare('SELECT id FROM games LIMIT 1').get()){
 const demo=seed(db);fs.writeFileSync('demo-credentials.json',JSON.stringify(demo,null,2));console.log('Demo tokens saved to demo-credentials.json');
}
const assets={'/':'../public/index.html','/login':'../public/index.html','/central':'../public/central.html','/central/cameras':'../public/central.html','/central/evidence':'../public/central.html','/central/radar':'../public/central.html','/central/comms':'../public/central.html','/ops.js':'../public/ops.js','/godot.js':'../public/godot.js','/ops.css':'../public/ops.css','/board.js':'../public/board.js','/zoom.js':'../public/zoom.js','/central/settings':'../public/central.html','/signs.js':'../public/signs.js','/calls.js':'../public/calls.js','/field.js':'../public/field.js','/satmap.js':'../public/satmap.js','/theme.css':'../public/theme.css','/fx.js':'../public/fx.js','/flow.js':'../public/flow.js','/conference.js':'../public/conference.js','/gps-lobby.js':'../public/gps-lobby.js','/gps-pc.js':'../public/gps-pc.js','/parked.js':'../public/parked.js','/pick.js':'../public/pick.js','/player':'../public/player.html','/login.js':'../public/login.js','/signals.js':'../public/signals.js','/signals.css':'../public/signals.css','/horror-scene.svg':'../public/horror-scene.svg','/logo.png':'../public/logo.png','/banner.jpg':'../public/banner.jpg','/icon.png':'../public/icon.png','/dev.js':'../public/dev.js','/powerups.js':'../public/powerups.js','/taccuino.js':'../public/taccuino.js','/go-to-sleep.wav':'../public/go-to-sleep.wav','/thisman.png':'../public/thisman.png','/ciochins.jpg':'../public/ciochins.jpg','/gnomo.jpg':'../public/gnomo.jpg','/pacciani.jpg':'../public/pacciani.jpg','/sword.wav':'../public/sword.wav'};
function analogPhoto(mime,bytes,extra=''){
 const image='data:'+mime+';base64,'+bytes.toString('base64');
 return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000"><defs><filter id="film"><feColorMatrix type="saturate" values=".58"/><feComponentTransfer><feFuncR type="linear" slope="1.22" intercept="-.06"/><feFuncG type="linear" slope="1.12" intercept="-.045"/><feFuncB type="linear" slope=".94" intercept="-.025"/></feComponentTransfer></filter><radialGradient id="shade"><stop offset=".48" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#050608" stop-opacity=".62"/></radialGradient><filter id="noise"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="11"/><feColorMatrix values=".32 0 0 0 .22 .32 0 0 0 .17 .32 0 0 0 .1 0 0 0 .15 0"/></filter></defs><rect width="1000" height="1000" fill="#141514"/><image href="${image}" x="0" y="0" width="1000" height="1000" preserveAspectRatio="xMidYMid meet" filter="url(#film)"/>${extra}<rect width="1000" height="1000" fill="url(#shade)"/><rect width="1000" height="1000" filter="url(#noise)" opacity=".26"/></svg>`);
}
const server=http.createServer(async(req,res)=>{
 const send=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj))};
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  const asset=/^\/join\/[A-Za-z0-9_-]{32}$/.test(path)?'../public/index.html':assets[path];
  if(req.method==='GET'&&asset){
   const mime=path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.svg')?'image/svg+xml':path.endsWith('.wav')?'audio/wav':path.endsWith('.png')?'image/png':path.endsWith('.jpg')?'image/jpeg':'text/html; charset=utf-8';
   let file;try{file=fs.readFileSync(new URL(asset,import.meta.url))}catch{return send(404,{error:'not found'})}
   res.writeHead(200,{'Content-Type':mime,'Referrer-Policy':'no-referrer'});res.end(file);return;
  }
  if(req.method==='POST'&&path==='/rooms'){
   let body='';for await(const chunk of req){body+=chunk;if(body.length>1024)return send(413,{error:'too large'})}
   JSON.parse(body||'{}');return send(201,createRoom(db));
  }
  if(req.method==='POST'&&path==='/rooms/join'){
   let body='';for await(const chunk of req){body+=chunk;if(body.length>1024)return send(413,{error:'too large'})}
   const a=JSON.parse(body||'{}');const {token,role,rejoined,gameId,playerId}=joinRoom(db,a.invite,a.name||'Giocatore',a.device);
   if(rejoined)findPeer(gameId,playerId)?.close(1000,'Nuova sessione');
   return send(200,{token,role,rejoined});
  }
  const p=authenticate(db,(req.headers.authorization||'').replace(/^Bearer /,''));if(!p)return send(401,{error:'unauthorized'});
  if(req.method==='GET'&&path==='/invite'){
   if(p.role!=='centralinista'&&!p.is_admin)return send(403,{error:'Solo l’host PC o il Centralinista può vedere l’invito.'});
   const room=db.prepare('SELECT invite FROM room_invites WHERE game_id=?').get(p.game_id);
   if(!room)return send(404,{error:'Invito non disponibile.'});
   const addresses=Object.values(os.networkInterfaces()).flat().filter(a=>a&&a.family==='IPv4'&&!a.internal).map(a=>a.address);
   return send(200,{invite:room.invite,publicBase:process.env.PUBLIC_BASE_URL||null,addresses});
  }
  if(req.method==='GET'&&['/state','/session'].includes(path))return send(200,snapshot(db,p.game_id,p.id));
  const jpg=new URL(req.url,'http://localhost').searchParams.has('jpg');
  const photoMatch=path.match(/^\/photos\/([0-9a-f-]{36})$/i);
  if(req.method==='GET'&&photoMatch){
   const photo=db.prepare('SELECT owner,mime,data FROM photos WHERE id=? AND game_id=?').get(photoMatch[1],p.game_id);
   if(!photo||(!p.is_admin&&p.role!=='centralinista'&&photo.owner!==p.id))return send(404,{error:'Foto non trovata.'});
   if(jpg){const data=await godotPhoto(photo.data);res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'});res.end(data);return}
   res.writeHead(200,{'Content-Type':photo.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(photo.data);return;
  }
  if(req.method==='POST'&&path==='/photos'){
   let body='';for await(const chunk of req){body+=chunk;if(body.length>2400000)return send(413,{error:'Foto troppo grande (massimo 1,5 MB).'})}
   const photoPhase=db.prepare('SELECT phase FROM games WHERE id=?').get(p.game_id)?.phase;
   if(p.is_admin||!p.alive||!['explorer','impostor','centralinista'].includes(p.role)||photoPhase==='LOBBY'||photoPhase?.startsWith('GAME_OVER')||photoPhase==='VICTORY_TEAM')return send(403,{error:'Le foto-prova sono disponibili agli esploratori e all’Impostore vivi durante il round.'});
   const a=JSON.parse(body||'{}'),match=typeof a.data==='string'&&a.data.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
   if(!match||typeof a.key!=='string'||a.key.length<1||a.key.length>120)return send(400,{error:'Foto-prova non valida.'});
   const sourceMime=match[1],bytes=Buffer.from(match[2],'base64');if(bytes.length>1500000||!bytes.length)return send(413,{error:'Foto troppo grande (massimo 1,5 MB).'});
   const digest=createHash('sha256').update(sourceMime).update(bytes).digest('hex'),central=p.role==='centralinista',near=!central&&(takePhotoRequest(db,p.game_id)||fogNear(db,p)),gnome=near?await gnomePhoto(db,p.game_id,bytes):undefined,shows=near?entityOf(db,p.game_id):undefined,visible=shows&&(shows!=='gnomo'||gnome)?shows:null,processed=analogPhoto(gnome?'image/jpeg':sourceMime,gnome||bytes,near?apparition(db,p.game_id,1000,1000):''),mime='image/svg+xml',g=p.game_id;
   db.exec('BEGIN IMMEDIATE');
   try{
    const old=db.prepare('SELECT request_hash,result FROM events WHERE game_id=? AND actor=? AND key=?').get(g,p.id,a.key);
    if(old){if(old.request_hash!==digest)throw Error('Idempotency key già usata per un’altra foto.');db.exec('COMMIT');return send(200,JSON.parse(old.result))}
    const id=randomUUID(),now=Date.now(),coins=central?0:db.prepare("SELECT 1 FROM events WHERE game_id=? AND actor=? AND type IN ('ADD_EVIDENCE','PHOTO_PROOF') AND created>?").get(g,p.id,now-60000)?0:db.prepare('SELECT coin_per_clue FROM games WHERE id=?').get(g)?.coin_per_clue||0;
    db.prepare('INSERT INTO photos(id,game_id,owner,mime,data,created,kind,shows) VALUES(?,?,?,?,?,?,?,?)').run(id,g,p.id,mime,processed,now,'proof',visible);
    if(coins)db.prepare('UPDATE games SET wallet=wallet+? WHERE id=?').run(coins,g);
    db.prepare('UPDATE games SET version=version+1 WHERE id=?').run(g);
    const result={ok:true,id,coins};db.prepare('INSERT INTO events(game_id,actor,key,request_hash,type,payload,result,created) VALUES(?,?,?,?,?,?,?,?)').run(g,p.id,a.key,digest,'PHOTO_PROOF',JSON.stringify({photo:id,mime,bytes:processed.length}),JSON.stringify(result),now);
    db.exec('COMMIT');broadcast();return send(201,result);
   }catch(e){db.exec('ROLLBACK');throw e}
  }
  if(req.method==='POST'&&path==='/action'){
   let body='';for await(const chunk of req){body+=chunk;if(body.length>16384)return send(413,{error:'too large'})}
   const a=JSON.parse(body);assertLobbyOnline(p,a.type,a.payload||{});
   const r=execute(db,p,a.key,a.type,a.payload||{});closeFarPhones(p.game_id,r.kicked);relogin(p.game_id,r.relogin);if(a.type==='BAN_PLAYER')closeBannedPlayer(p.game_id,a.payload?.target);if(a.type==='SHADOW'&&a.payload?.item==='DROP-CALL')shadowDropCall(p.game_id);broadcast();return send(200,r);
  }
  send(404,{error:'not found'});
 }catch(e){send(400,{error:e.message})}
});
const wss=new WebSocketServer({noServer:true,maxPayload:16384,perMessageDeflate:false});
const calls=new Map(), disconnected=new Map(), pendingSignals=new Map(), briefingRequests=new Map();
const ice=createIce().start();
server.on('upgrade',(req,sock,head)=>{if(req.url!=='/ws'){sock.destroy();return}wss.handleUpgrade(req,sock,head,ws=>wss.emit('connection',ws,req))});
const send=(ws,data)=>{if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(data))};
function current(ws){return ws.player&&db.prepare('SELECT * FROM players WHERE id=?').get(ws.player.id)}
function peers(g){return [...wss.clients].filter(w=>w.player?.game_id===g&&w.readyState===WebSocket.OPEN)}
function findPeer(g,id){return preferBrowser(peers(g).filter(w=>w.player.id===id))}
function closeBannedPlayer(g,id,reason='Bannato dall’host della lobby'){findPeer(g,id)?.close(1008,reason)}
function closeFarPhones(g,ids=[]){for(const id of ids)closeBannedPlayer(g,id,'GPS: sei troppo lontano dagli altri telefoni.')}
function relogin(g,ids=[]){for(const id of ids){const c=callFor(g,id);if(c)endCall(c.id,'Cambio Centralinista');for(const w of peers(g))if(w.player.id===id)w.close(4000,'Cambio postazione')}}
function assertLobbyOnline(p,type,payload){
 if(type==='START_ROUND'&&peers(p.game_id).map(current).filter(player=>player&&!player.is_admin).length<3)throw Error('Connetti almeno tre telefoni alla lobby prima di avviare il round.');
}
function broadcast(){
 const games=new Set([...wss.clients].filter(w=>w.player).map(w=>w.player.game_id));
 for(const g of games){
  const online=[...new Set(peers(g).map(w=>w.player.id))];
  for(const w of peers(g)){
   const m={type:'state',state:snapshot(db,g,w.player.id),online};
   if(current(w)?.role==='centralinista'){const c=gameCall(g);m.patch={links:links(g),busy:!!c,call:c?.patch?{id:c.id,names:c.names,live:c.accepted}:null}}
   if(w.iceVersion!==ice.state.version){m.iceServers=ice.state.servers;w.iceVersion=ice.state.version}
   send(w,m);
  }
 }
}
function peerKey(g,id){return g+':'+id}
function deliver(g,id,message){
 const peer=findPeer(g,id);
 if(peer){send(peer,message);return}
 const key=peerKey(g,id), queue=pendingSignals.get(key)||[];
 if(queue.length<100)queue.push(message);pendingSignals.set(key,queue);
}
function endCall(id,reason){
 const c=calls.get(id);if(!c)return;
 clearTimeout(c.naturalTimer);clearTimeout(c.restoreTimer);
 if(c.tap)for(const id of [c.host,c.target,c.tap])deliver(c.game,id,{type:'tap_end'});
 calls.delete(id);for(const p of [c.host,c.target]){
  pendingSignals.delete(peerKey(c.game,p));deliver(c.game,p,{type:'call_end',id,reason});
 }
}
function callFor(g,id){return [...calls.values()].find(c=>c.game===g&&(c.host===id||c.target===id))}
const gameCall=g=>[...calls.values()].find(c=>c.game===g);
const links=g=>db.prepare("SELECT COALESCE(SUM(quantity),0) n FROM inventory WHERE game_id=? AND item='PATCH-LINK'").get(g).n;
function ringTimeout(c){setTimeout(()=>{if(calls.has(c.id)&&!c.accepted)endCall(c.id,'Nessuna risposta')},30000).unref()}
function sendCall(c,message){for(const id of [c.host,c.target])deliver(c.game,id,message)}
// Il suono dell’entità della partita.
function scheduleWhisper(c){
 if(c.whispered)return;c.whispered=true;
 const game=db.prepare('SELECT dev_safe FROM games WHERE id=?').get(c.game);
 const look=lookOf(db,c.game);
 if(!look?.sound||(!game.dev_safe&&Math.random()>.6))return;
 setTimeout(()=>{if(calls.has(c.id))sendCall(c,{type:'call_whisper',id:c.id,sound:look.sound})},game.dev_safe?5000:8000+Math.random()*22000).unref();
}
function scheduleNaturalGlitch(c){
 if(!calls.has(c.id)||!c.accepted)return;scheduleWhisper(c);
 c.naturalTimer=setTimeout(()=>{if(!calls.has(c.id))return;if(Math.random()<.2)glitchCall(c);else scheduleNaturalGlitch(c)},22000+Math.random()*18000).unref();
}
function glitchCall(c){
 if(!calls.has(c.id)||c.glitched)return;
 clearTimeout(c.naturalTimer);
 c.glitched=true;sendCall(c,{type:'call_glitch',id:c.id,signal:'SIGNAL_LOST'});
 c.restoreTimer=setTimeout(()=>{if(!calls.has(c.id))return;c.glitched=false;sendCall(c,{type:'call_restore',id:c.id,signal:'SIGNAL_RESTORED'});scheduleNaturalGlitch(c)},5000+Math.random()*5000).unref();
}
function shadowDropCall(g){const call=[...calls.values()].find(c=>c.game===g&&c.accepted);if(call)glitchCall(call)}
function handleSignal(ws,a){
 if(a.type==='tap_signal'){const p=current(ws),c=calls.get(a.id);
  if(p&&c?.tap&&c.game===p.game_id&&(([c.host,c.target].includes(p.id)&&a.to===c.tap)||(p.id===c.tap&&[c.host,c.target].includes(a.to))))deliver(c.game,a.to,{type:'tap_signal',id:c.id,from:p.id,data:a.data});
  return;
 }
 const p=current(ws);if(!p)return;
 if(a.type?.startsWith('group_')){groupSignal(db,ws,p,a,peers(p.game_id),send);return}
 if(['call_start','call_patch'].includes(a.type)&&isGroup(db,p.game_id))throw Error('È in corso il briefing di gruppo.');
 if(a.type==='ping'){db.prepare('UPDATE players SET online_at=? WHERE id=?').run(Date.now(),p.id);send(ws,{type:'pong',stamp:a.stamp});return}
 if(p.is_admin&&['notice','call_start'].includes(a.type)&&db.prepare('SELECT phase FROM games WHERE id=?').get(p.game_id)?.phase!=='LOBBY')throw Error('L’host serve solo per le impostazioni.');
 if(a.type==='gps_request'){
   if(!p.is_admin&&p.role!=='centralinista')throw Error('Centralinista o host PC richiesto');
   for(const w of peers(p.game_id)){const q=current(w);if(q&&!q.is_admin&&q.id!==p.id)send(w,{type:'gps_request'})}
   return;
  }
  if(a.type==='gps_reply'){
   const name=db.prepare('SELECT name FROM players WHERE id=?').get(p.id)?.name||'Giocatore';
   const reply={type:'gps_reply',player:p.id,name,ok:a.ok===true,accuracy:Number(a.accuracy)||0,error:String(a.error||'').slice(0,60)};
   for(const w of peers(p.game_id)){const q=current(w);if(q&&(q.is_admin||q.role==='centralinista'))send(w,reply)}
   return;
  }
  if(a.type==='notice'){
  if((p.role!=='centralinista'&&!p.is_admin)||!['SIGNAL_LOST','SIGNAL_RESTORED','BRIEFING','RETURN_BASE'].includes(a.signal))throw Error('Segnale non autorizzato');
  const target=findPeer(p.game_id,a.target);if(!target||target===ws)throw Error('Giocatore offline');
  send(target,{type:'notice',signal:a.signal,from:p.id});send(ws,{type:'notice_sent',signal:a.signal,target:a.target});return;
 }
 if(a.type==='briefing_request'){
  if(p.role==='centralinista'||p.is_admin)throw Error('Il Centralinista e la postazione PC non possono richiedere un briefing.');
  const key=peerKey(p.game_id,p.id),now=Date.now(),last=briefingRequests.get(key)||0;
  if(now-last<15000)throw Error('Attendi qualche secondo prima di richiedere un altro briefing.');
  briefingRequests.set(key,now);
  const message={type:'notice',signal:'BRIEFING_REQUEST',from:p.id,fromName:p.name||'Giocatore'};
  const delayed=db.prepare("SELECT 1 FROM game_effects WHERE game_id=? AND item='DELAY' AND expires>? LIMIT 1").get(p.game_id,now);
  const broadcastBriefing=()=>{for(const player of db.prepare('SELECT id FROM players WHERE game_id=?').all(p.game_id))deliver(p.game_id,player.id,message)};
  if(delayed)setTimeout(broadcastBriefing,5000).unref();else broadcastBriefing();
  return;
 }
 if(a.type==='call_patch'){
  if(p.role!=='centralinista'||['LOBBY','VICTORY_TEAM'].includes(db.prepare('SELECT phase FROM games WHERE id=?').get(p.game_id).phase))throw Error('Collegamento non autorizzato.');
  if(gameCall(p.game_id))throw Error('C’è già una chiamata in corso.');
  if(!links(p.game_id))throw Error('Compra prima un PATCH-LINK.');
  const pair=[a.a,a.b].map(id=>db.prepare("SELECT id,name FROM players WHERE id=? AND game_id=? AND alive=1 AND is_admin=0 AND role<>'centralinista'").get(String(id),p.game_id));
  if(a.a===a.b||pair.some(q=>!q||!findPeer(p.game_id,q.id)))throw Error('Scegli due giocatori diversi, vivi e online.');
  const c={id:randomUUID(),game:p.game_id,host:pair[0].id,target:pair[1].id,accepted:false,patch:true,ready:new Set(),names:pair.map(q=>q.name)};calls.set(c.id,c);ringTimeout(c);
  pair.forEach((q,i)=>send(findPeer(c.game,q.id),{type:'call_incoming',id:c.id,fromName:'Centralinista: collegamento con '+pair[1-i].name,patch:true}));
  broadcast();return;
 }
 if(a.type==='call_start'){
  if(db.prepare('SELECT phase FROM games WHERE id=?').get(p.game_id)?.phase==='LOBBY')throw Error('Le chiamate voce si sbloccano all’avvio del round.');
  const targetId=p.role==='centralinista'||p.is_admin?a.target:db.prepare("SELECT id FROM players WHERE game_id=? AND role='centralinista' AND is_admin=0").get(p.game_id)?.id;
  const target=findPeer(p.game_id,targetId);
  if(gameCall(p.game_id))throw Error('C’è già una chiamata in corso.');
  if(!target||target===ws)throw Error('Il telefono da chiamare è offline: riapri la pagina di gioco su quel telefono.');
  const id=randomUUID();const c={id,game:p.game_id,host:p.id,target:targetId,accepted:false};calls.set(id,c);ringTimeout(c);
  send(ws,{type:'call_ringing',id,target:targetId});send(target,{type:'call_incoming',id,from:p.id,fromName:p.name||'Giocatore'});return;
 }
 const c=calls.get(a.id);
 if(!c||c.game!==p.game_id||(![c.host,c.target].includes(p.id)&&!(c.patch&&p.role==='centralinista'&&a.type==='call_end')))throw Error('Chiamata non valida');
 const other=findPeer(c.game,p.id===c.host?c.target:c.host);
 if(a.type==='call_end'){endCall(c.id,'Terminata');return}
  if(a.type==='call_accept'&&c.patch&&!c.accepted){
  c.ready.add(p.id);if(c.ready.size<2)return;
  if(!links(c.game)){endCall(c.id,'PATCH-LINK non disponibile');return}
  db.prepare("UPDATE inventory SET quantity=quantity-1 WHERE rowid=(SELECT rowid FROM inventory WHERE game_id=? AND item='PATCH-LINK' AND quantity>0 LIMIT 1)").run(c.game);
  c.accepted=true;deliver(c.game,c.host,{type:'call_accepted',id:c.id});deliver(c.game,c.target,{type:'call_connected',id:c.id});scheduleNaturalGlitch(c);broadcast();return;
 }
 if(a.type==='call_accept'&&!c.patch&&p.id===c.target&&!c.accepted){c.accepted=true;deliver(c.game,c.host,{type:'call_accepted',id:c.id});send(ws,{type:'call_connected',id:c.id});scheduleNaturalGlitch(c);return}
 if(a.type==='rtc'&&c.accepted&&a.data&&['offer','answer','ice'].includes(a.data.kind)){
  deliver(c.game,p.id===c.host?c.target:c.host,{type:'rtc',id:c.id,data:a.data});return;
 }
 throw Error('Messaggio non valido');
}
wss.on('connection',ws=>{
 ws.isAlive=true;ws.on('pong',()=>{ws.isAlive=true;if(ws.player)db.prepare('UPDATE players SET online_at=? WHERE id=?').run(Date.now(),ws.player.id)});
 const timeout=setTimeout(()=>{if(!ws.player)ws.close(1008,'authentication required')},5000);
 ws.on('close',()=>{
  clearTimeout(timeout);if(!ws.player)return;
  const {game_id:g,id}=ws.player,key=peerKey(g,id);
  if(findPeer(g,id)){broadcast();return}
  db.prepare('UPDATE players SET offline_since=? WHERE id=?').run(Date.now(),id);
  clearTimeout(disconnected.get(key));
  disconnected.set(key,setTimeout(()=>{
   disconnected.delete(key);if(findPeer(g,id))return;
   const c=callFor(g,id);if(c)endCall(c.id,'Connessione interrotta');
   pendingSignals.delete(key);
   db.prepare('UPDATE players SET x=NULL,y=NULL,gps_at=NULL,lat=NULL,lon=NULL,acc=NULL WHERE id=?').run(id);
   broadcast();
  },25000).unref());
  broadcast();
 });
 ws.on('message',raw=>{try{
  const a=JSON.parse(raw);
  if(!ws.player){ws.player=authenticate(db,a.token);if(!ws.player){ws.close(1008,'unauthorized');return}clearTimeout(timeout);ws.godot=a.client==='godot';db.prepare('UPDATE players SET online_at=?,offline_since=NULL WHERE id=?').run(Date.now(),ws.player.id);
   for(const other of peers(ws.player.game_id))if(other!==ws&&other.player.id===ws.player.id&&isGodot(other)===ws.godot)other.close(1000,'Nuova sessione');
   const key=peerKey(ws.player.game_id,ws.player.id);
   clearTimeout(disconnected.get(key));disconnected.delete(key);
   const c=callFor(ws.player.game_id,ws.player.id);
   if(c)send(ws,{type:'call_resume',id:c.id});
   for(const msg of pendingSignals.get(key)||[])send(ws,msg);pendingSignals.delete(key);
   broadcast();return;
  }
  if(a.type==='action'){const actor=current(ws);assertLobbyOnline(actor,a.action,a.payload||{});const extra=a.payload||{};let tapped;
   if(a.action==='BUY')extra.inCall=!!callFor(actor.game_id,actor.id);
   if(a.action==='USE'&&extra.item==='LISTEN'){tapped=[...calls.values()].find(c=>c.game===actor.game_id&&c.accepted&&![c.host,c.target].includes(actor.id));if(!tapped)throw Error('Nessuna chiamata in corso da ascoltare.')}
   const result=execute(db,actor,a.key,a.action,extra);
   if(tapped){tapped.tap=actor.id;for(const id of [tapped.host,tapped.target])deliver(tapped.game,id,{type:'tap_start',id:tapped.id,to:actor.id})}send(ws,{type:'ack',key:a.key,result});closeFarPhones(actor.game_id,result.kicked);relogin(actor.game_id,result.relogin);if(a.action==='BAN_PLAYER')closeBannedPlayer(actor.game_id,a.payload?.target);if(a.action==='SHADOW'&&a.payload?.item==='DROP-CALL')shadowDropCall(actor.game_id);broadcast();return}
  if(relay(ws,a,peers(ws.player.game_id),send))return;
  handleSignal(ws,a);
 }catch(e){send(ws,{type:'error',error:e.message})}});
});
// Heartbeat: scopre in ~5-10 s i telefoni spariti (dati mobili, tunnel) e chiude chiamata e sessione.
setInterval(()=>{for(const w of wss.clients){if(!w.isAlive){w.terminate();continue}w.isAlive=false;w.ping()}},15000).unref();
setInterval(()=>{try{for(const [g,ids] of tickFlow(db))relogin(g,ids);syncGroup(db,[...wss.clients].filter(w=>w.player),calls,endCall);tick(db);broadcast()}catch(e){console.error(e)}},1000).unref();
server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Console http://0.0.0.0:'+(process.env.PORT||3000)));

setInterval(()=>loadStreets(db).catch(e=>console.error(e)),5000).unref();

startRegistry(db,g=>peers(g).some(w=>current(w)?.is_admin));
initVision();
