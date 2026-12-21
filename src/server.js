import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {WebSocketServer,WebSocket} from 'ws';
import {openDB,seed,createRoom,joinRoom,authenticate,execute,snapshot} from './game.js';
import {initWorker,tick} from './worker.js';
import {createIce} from './ice.js';
const db=openDB(process.env.DB_PATH||'game.sqlite');initWorker(db);
if(!db.prepare('SELECT id FROM games LIMIT 1').get()){
 const demo=seed(db);fs.writeFileSync('demo-credentials.json',JSON.stringify(demo,null,2));console.log('Demo tokens saved to demo-credentials.json');
}
const assets={'/':'../public/index.html','/login':'../public/index.html','/central':'../public/central.html','/central/cameras':'../public/central.html','/central/evidence':'../public/central.html','/central/radar':'../public/central.html','/central/comms':'../public/central.html','/ops.js':'../public/ops.js','/ops.css':'../public/ops.css','/field.js':'../public/field.js','/satmap.js':'../public/satmap.js','/player':'../public/player.html','/login.js':'../public/login.js','/signals.js':'../public/signals.js','/signals.css':'../public/signals.css','/horror-scene.svg':'../public/horror-scene.svg'};
const server=http.createServer(async(req,res)=>{
 const send=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj))};
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  const asset=/^\/join\/[A-Za-z0-9_-]{32}$/.test(path)?'../public/index.html':assets[path];
  if(req.method==='GET'&&asset){
   const mime=path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8';
   res.writeHead(200,{'Content-Type':mime,'Referrer-Policy':'no-referrer'});res.end(fs.readFileSync(new URL(asset,import.meta.url)));return;
  }
  if(req.method==='POST'&&path==='/rooms'){
   let body='';for await(const chunk of req){body+=chunk;if(body.length>1024)return send(413,{error:'too large'})}
   const a=JSON.parse(body||'{}');return send(201,createRoom(db,a.name||"Centralinista"));
  }
  if(req.method==='POST'&&path==='/rooms/join'){
   let body='';for await(const chunk of req){body+=chunk;if(body.length>1024)return send(413,{error:'too large'})}
   const a=JSON.parse(body||'{}');return send(200,joinRoom(db,a.invite,a.name||'Giocatore'));
  }
  const p=authenticate(db,(req.headers.authorization||'').replace(/^Bearer /,''));if(!p)return send(401,{error:'unauthorized'});
  if(req.method==='GET'&&path==='/invite'){
   if(p.role!=='host'&&!p.is_admin)return send(403,{error:'Solo l’host della lobby può vedere l’invito.'});
   const room=db.prepare('SELECT invite FROM room_invites WHERE game_id=?').get(p.game_id);
   if(!room)return send(404,{error:'Invito non disponibile.'});
   const addresses=Object.values(os.networkInterfaces()).flat().filter(a=>a&&a.family==='IPv4'&&!a.internal).map(a=>a.address);
   return send(200,{invite:room.invite,publicBase:process.env.PUBLIC_BASE_URL||null,addresses});
  }
  if(req.method==='GET'&&['/state','/session'].includes(path))return send(200,snapshot(db,p.game_id,p.id));
  if(req.method==='POST'&&path==='/action'){
   let body='';for await(const chunk of req){body+=chunk;if(body.length>16384)return send(413,{error:'too large'})}
   const a=JSON.parse(body);assertLobbyOnline(p,a.type,a.payload||{});
   const r=execute(db,p,a.key,a.type,a.payload||{});if(a.type==='BAN_PLAYER')closeBannedPlayer(p.game_id,a.payload?.target);broadcast();return send(200,r);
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
function findPeer(g,id){return peers(g).find(w=>w.player.id===id)}
function closeBannedPlayer(g,id){findPeer(g,id)?.close(1008,'Bannato dall’host della lobby')}
function assertLobbyOnline(p,type,payload){
 if(type==='START_ROUND'&&peers(p.game_id).map(current).filter(player=>player&&!player.is_admin).length<3)throw Error('Connetti almeno tre telefoni alla lobby prima di avviare il round.');
 if(type==='CHANGE_HOST'&&!findPeer(p.game_id,payload.target))throw Error('Il nuovo Centralinista deve essere online.');
}
function broadcast(){
 const games=new Set([...wss.clients].filter(w=>w.player).map(w=>w.player.game_id));
 for(const g of games){
  const online=[...new Set(peers(g).map(w=>w.player.id))];
  for(const w of peers(g)){
   const m={type:'state',state:snapshot(db,g,w.player.id),online};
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
 calls.delete(id);for(const p of [c.host,c.target]){
  pendingSignals.delete(peerKey(c.game,p));deliver(c.game,p,{type:'call_end',id,reason});
 }
}
function callFor(g,id){return [...calls.values()].find(c=>c.game===g&&(c.host===id||c.target===id))}
function handleSignal(ws,a){
 const p=current(ws);if(!p)return;
 if(a.type==='ping'){db.prepare('UPDATE players SET online_at=? WHERE id=?').run(Date.now(),p.id);send(ws,{type:'pong',stamp:a.stamp});return}
 if(a.type==='notice'){
  if(p.role!=='host'||!['SIGNAL_LOST','SIGNAL_RESTORED','BRIEFING','RETURN_BASE'].includes(a.signal))throw Error('Segnale non autorizzato');
  const target=findPeer(p.game_id,a.target);if(!target||target===ws)throw Error('Giocatore offline');
  send(target,{type:'notice',signal:a.signal,from:p.id});send(ws,{type:'notice_sent',signal:a.signal,target:a.target});return;
 }
 if(a.type==='briefing_request'){
  if(p.role==='host')throw Error('Il Centralinista non può richiedere un briefing.');
  const key=peerKey(p.game_id,p.id),now=Date.now(),last=briefingRequests.get(key)||0;
  if(now-last<15000)throw Error('Attendi qualche secondo prima di richiedere un altro briefing.');
  briefingRequests.set(key,now);
  const message={type:'notice',signal:'BRIEFING_REQUEST',from:p.id,fromName:p.name||'Giocatore'};
  for(const player of db.prepare('SELECT id FROM players WHERE game_id=?').all(p.game_id))deliver(p.game_id,player.id,message);
  return;
 }
 if(a.type==='call_start'){
  if(db.prepare('SELECT phase FROM games WHERE id=?').get(p.game_id)?.phase==='LOBBY')throw Error('Le chiamate voce si sbloccano all’avvio del round.');
  const targetId=p.role==='host'?a.target:db.prepare("SELECT id FROM players WHERE game_id=? AND role='host'").get(p.game_id)?.id;
  const target=findPeer(p.game_id,targetId);
  if(!target||target===ws||callFor(p.game_id,p.id)||callFor(p.game_id,targetId))throw Error('Centralinista non disponibile per una chiamata.');
  const id=randomUUID();const c={id,game:p.game_id,host:p.id,target:targetId,accepted:false};calls.set(id,c);
  send(ws,{type:'call_ringing',id,target:targetId});send(target,{type:'call_incoming',id,from:p.id,fromName:p.name||'Giocatore'});return;
 }
 const c=calls.get(a.id);
 if(!c||c.game!==p.game_id||![c.host,c.target].includes(p.id))throw Error('Chiamata non valida');
 const other=findPeer(c.game,p.id===c.host?c.target:c.host);
 if(a.type==='call_end'){endCall(c.id,'Terminata');return}
 if(a.type==='call_accept'&&p.id===c.target&&!c.accepted){c.accepted=true;deliver(c.game,c.host,{type:'call_accepted',id:c.id});send(ws,{type:'call_connected',id:c.id});return}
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
  if(!ws.player){ws.player=authenticate(db,a.token);if(!ws.player){ws.close(1008,'unauthorized');return}clearTimeout(timeout);db.prepare('UPDATE players SET online_at=? WHERE id=?').run(Date.now(),ws.player.id);
   for(const other of peers(ws.player.game_id))if(other!==ws&&other.player.id===ws.player.id)other.close(1000,'Nuova sessione');
   const key=peerKey(ws.player.game_id,ws.player.id);
   clearTimeout(disconnected.get(key));disconnected.delete(key);
   const c=callFor(ws.player.game_id,ws.player.id);
   if(c)send(ws,{type:'call_resume',id:c.id});
   for(const msg of pendingSignals.get(key)||[])send(ws,msg);pendingSignals.delete(key);
   broadcast();return;
  }
  if(a.type==='action'){const actor=current(ws);assertLobbyOnline(actor,a.action,a.payload||{});const result=execute(db,actor,a.key,a.action,a.payload||{});send(ws,{type:'ack',key:a.key,result});if(a.action==='BAN_PLAYER')closeBannedPlayer(actor.game_id,a.payload?.target);broadcast();return}
  handleSignal(ws,a);
 }catch(e){send(ws,{type:'error',error:e.message})}});
});
// Heartbeat: scopre in ~5-10 s i telefoni spariti (dati mobili, tunnel) e chiude chiamata e sessione.
setInterval(()=>{for(const w of wss.clients){if(!w.isAlive){w.terminate();continue}w.isAlive=false;w.ping()}},15000).unref();
setInterval(()=>{try{tick(db);broadcast()}catch(e){console.error(e)}},1000).unref();
server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Console http://0.0.0.0:'+(process.env.PORT||3000)));
