import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
export const profiles = [
 ['SUB-09',1,3,12,2,[0.7,0.2,0.1]],['KETER-V',5,5,18,3,[0.3,0.5,0.2]],
 ['VOX-0',2,4,14,2,[0.8,0.1,0.1]],['NULL-7',3,4,16,2,[0.1,0.7,0.2]],['ARCH-4',4,5,20,3,[0.2,0.2,0.6]]
].map(([id,step_meters,tick_interval_sec,aggro_radius_m,kill_corridor_tolerance_m,w])=>({id,step_meters,tick_interval_sec,aggro_radius_m,kill_corridor_tolerance_m,signature_profile:{audio:w[0],telemetry:w[1],photo:w[2]}}));
const hash=s=>createHash('sha256').update(s).digest('hex');
export function openDB(path=':memory:'){
 const db=new DatabaseSync(path);
 db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, phase TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, vote_deadline INTEGER, base_x REAL NOT NULL, base_y REAL NOT NULL, wallet INTEGER NOT NULL DEFAULT 20);
 CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES games(id), role TEXT NOT NULL CHECK(role IN ('host','explorer','impostor')), token_hash TEXT UNIQUE NOT NULL, alive INTEGER NOT NULL DEFAULT 1, inside_base INTEGER NOT NULL DEFAULT 0, pending INTEGER NOT NULL DEFAULT 0, x REAL, y REAL, gps_at INTEGER, ble_at INTEGER, ble_target TEXT, ble_rssi REAL, vote TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS one_host ON players(game_id) WHERE role='host';
 CREATE UNIQUE INDEX IF NOT EXISTS one_impostor ON players(game_id) WHERE role='impostor';
 CREATE TABLE IF NOT EXISTS entities(game_id TEXT NOT NULL REFERENCES games(id), id TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, next_tick INTEGER NOT NULL, PRIMARY KEY(game_id,id));
 CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT, game_id TEXT NOT NULL REFERENCES games(id), actor TEXT NOT NULL, key TEXT NOT NULL, request_hash TEXT NOT NULL, type TEXT NOT NULL, payload TEXT NOT NULL, result TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE(game_id,actor,key));
 CREATE TABLE IF NOT EXISTS inventory(game_id TEXT NOT NULL, player_id TEXT NOT NULL, item TEXT NOT NULL, quantity INTEGER NOT NULL, PRIMARY KEY(game_id,player_id,item));
 CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, game_id TEXT NOT NULL, owner TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS evidence(id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES games(id), author TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL, pinned INTEGER NOT NULL DEFAULT 0, x REAL NOT NULL DEFAULT 0, y REAL NOT NULL DEFAULT 0, created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS props(game_id TEXT NOT NULL REFERENCES games(id), id TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, PRIMARY KEY(game_id,id));
 CREATE TABLE IF NOT EXISTS tokens(game_id TEXT NOT NULL REFERENCES games(id), id TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, collected_by TEXT, collected_at INTEGER, PRIMARY KEY(game_id,id));
  CREATE TABLE IF NOT EXISTS warnings(game_id TEXT, entity TEXT, player TEXT, since INTEGER, PRIMARY KEY(game_id,entity,player));
  CREATE TABLE IF NOT EXISTS room_codes(code TEXT PRIMARY KEY, game_id TEXT NOT NULL UNIQUE REFERENCES games(id), joined INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS room_invites(invite TEXT PRIMARY KEY, game_id TEXT NOT NULL UNIQUE REFERENCES games(id), joined INTEGER NOT NULL DEFAULT 0);
 `);
 const columns=(table)=>db.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name);
 for(const [table,column,definition] of [['players','name','TEXT'],['games','origin_lat','REAL'],['games','origin_lon','REAL'],['games','radius_m','REAL'],['games','origin_auto','INTEGER NOT NULL DEFAULT 1'],['players','lat','REAL'],['players','lon','REAL'],['players','acc','REAL']]){
  if(!columns(table).includes(column))db.exec('ALTER TABLE '+table+' ADD COLUMN '+column+' '+definition);
 }
 for(const g of db.prepare('SELECT id FROM games WHERE radius_m IS NULL').all())ensureProps(db,g.id);
 for(const r of db.prepare('SELECT game_id,joined FROM room_codes WHERE game_id NOT IN (SELECT game_id FROM room_invites)').all())
  db.prepare('INSERT INTO room_invites VALUES(?,?,?)').run(randomBytes(24).toString('base64url'),r.game_id,r.joined);
 return db;
}
function ensureProps(db,g){
 const insert=db.prepare('INSERT OR IGNORE INTO props VALUES(?,?,?,?)');
 const seed=createHash('sha256').update(g).digest();
 for(let i=0;i<3;i++)insert.run(g,'PROP-0'+(i+1),Math.round((seed[i]/255-.5)*100),Math.round((seed[i+3]/255-.5)*100));
}
export const TOKEN_RANGE_M=6, MAX_GPS_ACCURACY_M=25;
// Punti casuali uniformi in una corona circolare [minR,radius] attorno al centro, con distanza minima reciproca.
export function scatterPoints(n,{radius,minR=0,minSep=0,cx=0,cy=0,rng=Math.random}){
 const pts=[];
 for(let i=0;i<n;i++){
  let c;
  for(let attempt=0;attempt<80;attempt++){
   const a=rng()*2*Math.PI,r=Math.sqrt(minR*minR+rng()*(radius*radius-minR*minR));
   c={x:Math.round((cx+Math.cos(a)*r)*10)/10,y:Math.round((cy+Math.sin(a)*r)*10)/10};
   if(pts.every(q=>Math.hypot(q.x-c.x,q.y-c.y)>=minSep))break;
  }
  pts.push(c);
 }
 return pts;
}
const metersBetween=(aLat,aLon,bLat,bLon)=>Math.hypot((bLon-aLon)*Math.PI/180*6371000*Math.cos(aLat*Math.PI/180),(bLat-aLat)*Math.PI/180*6371000);
// Corregge la base con i telefoni "verificati" (check-in approvato dall'host, precisione dichiarata <= 25 m).
// Solo in ACT1 e solo se l'host non ha fissato la base a mano.
function refineOrigin(db,s,g,now){
 if(!s.origin_auto||s.origin_lat==null||s.phase!=='ACT1')return;
 const ps=db.prepare("SELECT id,lat,lon,acc FROM players WHERE game_id=? AND role='explorer' AND alive=1 AND inside_base=1 AND lat IS NOT NULL AND acc IS NOT NULL AND acc<=? AND gps_at BETWEEN ? AND ?").all(g,MAX_GPS_ACCURACY_M,now-15000,now);
 if(!ps.length)return;
 for(const a of ps)for(const b of ps)if(metersBetween(a.lat,a.lon,b.lat,b.lon)>Math.max(30,a.acc+b.acc))return;
 let w=0,lat=0,lon=0;
 for(const q of ps){const k=1/Math.max(3,q.acc)**2;w+=k;lat+=k*q.lat;lon+=k*q.lon}
 lat/=w;lon/=w;
 const dist=metersBetween(s.origin_lat,s.origin_lon,lat,lon),best=Math.min(...ps.map(q=>q.acc));
 if(dist<=Math.max(15,best)||dist>5000)return;
 const moved={...s,origin_lat:lat,origin_lon:lon};
 db.prepare('UPDATE games SET origin_lat=?,origin_lon=? WHERE id=?').run(lat,lon,g);
 for(const q of db.prepare('SELECT id,lat,lon FROM players WHERE game_id=? AND lat IS NOT NULL').all(g)){
  const c=coordinates(moved,q.lat,q.lon);db.prepare('UPDATE players SET x=?,y=? WHERE id=?').run(c.x,c.y,q.id);
 }
 db.prepare('INSERT INTO events(game_id,actor,key,request_hash,type,payload,result,created) VALUES(?,?,?,?,?,?,?,?)').run(g,'system',randomUUID(),'system','ORIGIN_CORRECTED',JSON.stringify({meters:Math.round(dist),players:ps.length}),'{}',now);
}
function intIn(value,def,min,max,label){
 const n=value===undefined?def:Number(value);
 if(!Number.isInteger(n)||n<min||n>max)throw new Error(label+' non valido ('+min+'-'+max+').');
 return n;
}
function scatter(db,s,payload,now){
 if(s.origin_lat==null)fail('Imposta prima il riferimento GPS.');
 const radius=Number(payload.radius);
 if(!Number.isFinite(radius)||radius<20||radius>5000)fail('Raggio non valido (20-5000 m).');
 const nTokens=intIn(payload.tokens,12,0,200,'Numero di token'),nProps=intIn(payload.props,6,0,50,'Numero di prop');
 const g=s.id,cx=s.base_x,cy=s.base_y;
 db.prepare('DELETE FROM tokens WHERE game_id=?').run(g);db.prepare('DELETE FROM props WHERE game_id=?').run(g);db.prepare('DELETE FROM warnings WHERE game_id=?').run(g);
 const spacing=n=>Math.min(8,radius/Math.sqrt(Math.max(1,n))/2),clear=Math.min(5,radius/4);
 scatterPoints(nTokens,{radius,minR:clear,minSep:spacing(nTokens),cx,cy}).forEach((q,i)=>db.prepare('INSERT INTO tokens(game_id,id,x,y) VALUES(?,?,?,?)').run(g,'TOKEN-'+String(i+1).padStart(3,'0'),q.x,q.y));
 scatterPoints(nProps,{radius,minR:clear,minSep:spacing(nProps),cx,cy}).forEach((q,i)=>db.prepare('INSERT INTO props VALUES(?,?,?,?)').run(g,'PROP-'+String(i+1).padStart(2,'0'),q.x,q.y));
 const ents=db.prepare('SELECT id FROM entities WHERE game_id=? ORDER BY id').all(g);
 scatterPoints(ents.length,{radius,minR:radius*.4,minSep:Math.min(15,radius/4),cx,cy}).forEach((q,i)=>db.prepare('UPDATE entities SET x=?,y=?,next_tick=? WHERE game_id=? AND id=?').run(q.x,q.y,now+10000,g,ents[i].id));
 db.prepare('UPDATE games SET radius_m=? WHERE id=?').run(radius,g);
 return {radius,tokens:nTokens,props:nProps,entities:ents.length};
}
function validName(value){
 if(typeof value!=='string')throw new Error('Inserisci un nome.');
 const n=value.trim().replace(/\s+/g,' ');
 if(n.length<2||n.length>24||!/^[\p{L}\p{N} _.-]+$/u.test(n))throw new Error('Nome non valido (2-24 caratteri).');
 return n;
}
function setName(db,g,id,value){
 const n=validName(value);
 if(db.prepare('SELECT 1 FROM players WHERE game_id=? AND id<>? AND lower(name)=lower(?)').get(g,id,n))throw new Error('Nome già utilizzato.');
 db.prepare('UPDATE players SET name=? WHERE id=? AND game_id=?').run(n,id,g);
}
export function seed(db){
 const id=randomUUID(), tokens={};
 db.prepare('INSERT INTO games(id,phase,base_x,base_y) VALUES(?,?,?,?)').run(id,'ACT1',0,0);
 for(const [name,role] of [['host','host'],['e1','explorer'],['e2','explorer'],['impostor','impostor']]){
  const token=randomBytes(24).toString('hex'); tokens[name]=token;
  db.prepare('INSERT INTO players(id,game_id,role,token_hash,inside_base) VALUES(?,?,?,?,?)').run(id+'-'+name,id,role,hash(token),role==='host'?1:0);
 }
 ensureProps(db,id);
 for(const [i,p] of profiles.entries()) db.prepare('INSERT INTO entities VALUES(?,?,?,?,?)').run(id,p.id,100+i*18,100+(i%3)*22,Date.now()+10000);
 return {id,tokens};
}
export function createRoom(db,name="Centralinista"){
 validName(name);
 const created=seed(db), hostToken=created.tokens.host;
 setName(db,created.id,created.id+"-host",name);
 db.prepare("DELETE FROM players WHERE game_id=? AND role<>'host'").run(created.id);
 const invite=randomBytes(24).toString('base64url');
 db.prepare('INSERT INTO room_invites(invite,game_id) VALUES(?,?)').run(invite,created.id);
 return {invite,token:hostToken};
}
export function joinRoom(db,invite,name="Giocatore"){
 validName(name);
 if(typeof invite!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(invite))throw new Error('Link di invito non valido.');
 const room=db.prepare('SELECT * FROM room_invites WHERE invite=?').get(invite);
 if(!room)throw new Error('Invito non trovato.');
 const role=room.joined===2?'impostor':'explorer', token=randomBytes(24).toString('hex');
 const id=room.game_id+'-'+randomUUID();
 if(db.prepare('SELECT 1 FROM players WHERE game_id=? AND lower(name)=lower(?)').get(room.game_id,validName(name)))throw new Error('Nome già utilizzato.');
 db.prepare('INSERT INTO players(id,game_id,role,token_hash,inside_base) VALUES(?,?,?,?,0)').run(id,room.game_id,role,hash(token));
 setName(db,room.game_id,id,name);
 db.prepare('UPDATE room_invites SET joined=joined+1 WHERE invite=?').run(invite);
 return {token,role};
}
export function authenticate(db,token){return typeof token==='string'?db.prepare('SELECT * FROM players WHERE token_hash=?').get(hash(token)):undefined}
export function segmentDistance(ax,ay,bx,by,x,y){
 const dx=bx-ax,dy=by-ay,d=dx*dx+dy*dy;
 const t=d?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/d)):0;
 return Math.hypot(x-ax-t*dx,y-ay-t*dy);
}
const fail=m=>{throw new Error(m)};
function game(db,id){return db.prepare('SELECT * FROM games WHERE id=?').get(id)||fail('game missing')}
function player(db,id,g){return db.prepare('SELECT * FROM players WHERE id=? AND game_id=?').get(id,g)||fail('player missing')}
function settle(db,g,now){
 const s=game(db,g); if(s.phase.startsWith('GAME_OVER'))return;
 const ps=db.prepare('SELECT * FROM players WHERE game_id=?').all(g);
 const host=ps.find(p=>p.role==='host');
 const explorers=ps.filter(p=>p.role==='explorer'&&p.alive);
 if(!host?.alive&&!ps.some(p=>p.alive&&p.inside_base&&p.role==='explorer')){
  db.prepare("UPDATE games SET phase='GAME_OVER_WIPE' WHERE id=?").run(g);return;
 }
 if(host?.alive&&!explorers.length&&s.phase!=='LAST_MAN_STANDING'&&(ps.some(p=>p.role==='explorer')||s.phase!=='ACT1')){
  db.prepare("UPDATE games SET phase='LAST_MAN_STANDING',vote_deadline=? WHERE id=?").run(now+60000,g);
 }
}
export function snapshot(db,g,actor){
 const s=game(db,g), ps=db.prepare('SELECT id,name,role,alive,inside_base,pending,x,y,gps_at FROM players WHERE game_id=?').all(g);
 const me=ps.find(p=>p.id===actor);
 const display=p=>({...p,name:p.name||p.id.split('-').at(-1)});
 const {origin_lat,origin_lon,radius_m,origin_auto,...safeGame}=s;
 const host=me?.role==='host';
 return {game:{...safeGame,origin_set:origin_lat!=null,...(host?{origin_lat,origin_lon,radius_m,origin_auto}:radius_m&&origin_lat!=null?{zone:{lat:origin_lat,lon:origin_lon,radius:radius_m,base_x:s.base_x,base_y:s.base_y}}:{})},me:me?display(me):null,
 players:host?ps.map(display):ps.map(p=>({id:p.id,name:display(p).name,alive:p.alive,inside_base:p.inside_base,...(p.id===actor?display(p):{})})),
 entities:host?db.prepare('SELECT * FROM entities WHERE game_id=?').all(g):undefined,
 props:host?db.prepare('SELECT id,x,y FROM props WHERE game_id=? ORDER BY id').all(g):undefined,
 tokens:host?db.prepare('SELECT id,x,y,collected_by,collected_at FROM tokens WHERE game_id=? ORDER BY id').all(g):undefined,
 tokens_nearby:host?undefined:nearbyTokens(db,g,me),
 token_progress:db.prepare('SELECT COUNT(*) total,COUNT(collected_by) collected FROM tokens WHERE game_id=?').get(g),
 evidence:host?db.prepare('SELECT * FROM evidence WHERE game_id=? ORDER BY created DESC').all(g):db.prepare('SELECT * FROM evidence WHERE game_id=? AND author=? ORDER BY created DESC').all(g,actor),
 activity:host?db.prepare("SELECT seq,type,payload,created FROM events WHERE game_id=? AND actor='system' ORDER BY seq DESC LIMIT 50").all(g).map(e=>({...e,payload:JSON.parse(e.payload)})):undefined};
}
function nearbyTokens(db,g,me,now=Date.now()){
 if(!me||!Number.isFinite(me.x)||!me.gps_at||now-me.gps_at>15000)return [];
 return db.prepare('SELECT id,x,y FROM tokens WHERE game_id=? AND collected_by IS NULL').all(g).filter(t=>Math.hypot(t.x-me.x,t.y-me.y)<=40);
}
function coordinates(s,lat,lon){
 if(s.origin_lat==null||s.origin_lon==null)fail('Imposta prima il riferimento GPS.');
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)fail('Coordinate non valide.');
 const rad=Math.PI/180,R=6371000;
 const x=(lon-s.origin_lon)*rad*R*Math.cos(s.origin_lat*rad)+s.base_x;
 const y=(lat-s.origin_lat)*rad*R+s.base_y;
 if(Math.abs(x)>1e6||Math.abs(y)>1e6)fail('Posizione fuori area.');
 return {x,y};
}
export function execute(db,actor,key,type,payload={},now=Date.now()){
 if(!actor||typeof key!=='string'||!key.length||key.length>120||!payload||typeof payload!=='object')fail('invalid request');
 const g=actor.game_id, digest=hash(JSON.stringify([type,payload]));
 db.exec('BEGIN IMMEDIATE');
 try{
  const old=db.prepare('SELECT * FROM events WHERE game_id=? AND actor=? AND key=?').get(g,actor.id,key);
  if(old){if(old.request_hash!==digest)fail('idempotency conflict');db.exec('COMMIT');return JSON.parse(old.result)}
  const p=player(db,actor.id,g), s=game(db,g);
  if(s.phase.startsWith('GAME_OVER'))fail('game ended');
  if(!p.alive)fail('player eliminated');
  const extra={};
  const host=()=>{if(p.role!=='host')fail('host required')};
  const target=()=>player(db,payload.target,g);
  switch(type){
   case 'SET_NAME':setName(db,g,p.id,payload.name);break;
   case 'SET_ORIGIN':{
    host();const {lat,lon}=payload;
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>89||Math.abs(lon)>180)fail('Coordinate non valide.');
    db.prepare('UPDATE games SET origin_lat=?,origin_lon=?,origin_auto=? WHERE id=?').run(lat,lon,payload.source==='manual'?0:1,g);break;
   }
   case 'ORIGIN_AUTO':host();db.prepare('UPDATE games SET origin_auto=? WHERE id=?').run(payload.enabled===true?1:0,g);break;
   case 'SCATTER':{host();extra.scatter=scatter(db,s,payload,now);break}
   case 'GPS_STOP':db.prepare('UPDATE players SET x=NULL,y=NULL,gps_at=NULL,lat=NULL,lon=NULL,acc=NULL WHERE id=?').run(p.id);break;
   case 'ADD_EVIDENCE':{
    const title=String(payload.title||'').trim(),description=String(payload.description||'').trim(),category=payload.category||'Osservazione';
    if(title.length<2||title.length>80||description.length>1000||!['Osservazione','Traccia','Evento','Oggetto'].includes(category))fail('Prova non valida.');
    db.prepare('INSERT INTO evidence VALUES(?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),g,p.id,title,description,category,p.role==='host'?1:0,60+Math.random()*650,45+Math.random()*460,now);break;
   }
   case 'PIN_EVIDENCE':case 'MOVE_EVIDENCE':case 'DELETE_EVIDENCE':{
    host();const e=db.prepare('SELECT * FROM evidence WHERE id=? AND game_id=?').get(payload.id,g);if(!e)fail('Prova non trovata.');
    if(type==='PIN_EVIDENCE')db.prepare('UPDATE evidence SET pinned=1 WHERE id=?').run(e.id);
    if(type==='MOVE_EVIDENCE'){if(!Number.isFinite(payload.x)||!Number.isFinite(payload.y))fail('Posizione non valida.');db.prepare('UPDATE evidence SET x=?,y=? WHERE id=?').run(Math.max(0,Math.min(900,payload.x)),Math.max(0,Math.min(650,payload.y)),e.id)}
    if(type==='DELETE_EVIDENCE')db.prepare('DELETE FROM evidence WHERE id=?').run(e.id);
    break;
   }
   case 'GPS':{
    const {x,y}=payload.lat!==undefined?coordinates(s,payload.lat,payload.lon):payload;if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>1e6||Math.abs(y)>1e6)fail('invalid local coordinates');
    const raw=payload.lat!==undefined;
    db.prepare('UPDATE players SET x=?,y=?,gps_at=?,lat=?,lon=?,acc=? WHERE id=?').run(x,y,now,raw?payload.lat:null,raw?payload.lon:null,raw&&Number.isFinite(payload.accuracy)?payload.accuracy:null,p.id);
    if(raw&&p.role!=='host'&&p.inside_base)refineOrigin(db,s,g,now);
    if(p.role!=='host'&&!(Number.isFinite(payload.accuracy)&&payload.accuracy>MAX_GPS_ACCURACY_M)){
     const hits=db.prepare('SELECT id FROM tokens WHERE game_id=? AND collected_by IS NULL AND (x-?)*(x-?)+(y-?)*(y-?)<=?').all(g,x,x,y,y,TOKEN_RANGE_M*TOKEN_RANGE_M);
     for(const t of hits)db.prepare('UPDATE tokens SET collected_by=?,collected_at=? WHERE game_id=? AND id=?').run(p.id,now,g,t.id);
     if(hits.length){extra.collected=hits.map(t=>t.id);db.prepare('INSERT INTO events(game_id,actor,key,request_hash,type,payload,result,created) VALUES(?,?,?,?,?,?,?,?)').run(g,'system',randomUUID(),'system','TOKEN_COLLECTED',JSON.stringify({player:p.id,count:hits.length}),'{}',now)}
    }
    break;
   }
   case 'REQUEST_CHECKIN': if(p.role!=='explorer')fail('explorer required');db.prepare('UPDATE players SET pending=1 WHERE id=?').run(p.id);break;
   case 'APPROVE_CHECKIN':{host();const t=target();if(!t.alive||!t.pending||t.role!=='explorer')fail('invalid check-in');db.prepare('UPDATE players SET inside_base=1,pending=0 WHERE id=?').run(t.id);break;}
   case 'LEAVE_BASE':db.prepare('UPDATE players SET inside_base=0,pending=0 WHERE id=?').run(p.id);break;
   case 'HANDOFF':{host();const t=target();if(!t.alive||!t.inside_base||t.role!=='explorer')fail('target must be inside base');
    db.prepare("UPDATE players SET role='explorer' WHERE id=?").run(p.id);db.prepare("UPDATE players SET role='host' WHERE id=?").run(t.id);break;}
   case 'BLE_CONFIRM':{
    if(p.role!=='impostor')fail('impostor required');const t=target();
    if(!t.alive||!(t.role==='explorer'||(t.role==='host'&&s.phase==='LAST_MAN_STANDING')))fail('invalid target');
    if(t.role==='explorer'&&t.inside_base)fail('target protected');
    const others=db.prepare("SELECT * FROM players WHERE game_id=? AND alive=1 AND role IN ('host','explorer') AND id<>?").all(g,t.id);
    if(t.role==='explorer'&&(!t.gps_at||now-t.gps_at<0||now-t.gps_at>=15000||others.some(o=>!o.gps_at||now-o.gps_at<0||now-o.gps_at>=15000)))fail('fresh positions required');
    if(t.role==='explorer'&&others.some(o=>o.gps_at&&now-o.gps_at<15000&&t.gps_at&&now-t.gps_at<15000&&Math.hypot(o.x-t.x,o.y-t.y)<10))fail('target not isolated');
    if(payload.foreground!==true||!Number.isFinite(payload.rssi)||payload.rssi < -65||!Number.isFinite(payload.observedAt)||now-payload.observedAt<0||now-payload.observedAt>5000)fail('invalid BLE evidence');
    if(t.role==='host'){if(payload.arrived!==true)fail('arrival required');db.prepare("UPDATE games SET phase='GAME_OVER_IMPOSTOR' WHERE id=?").run(g);}
    db.prepare('UPDATE players SET alive=0,inside_base=0 WHERE id=?').run(t.id);break;
   }
   case 'ADVANCE':{host();const next={ACT1:'ACT2',ACT2:'ACT3'}[s.phase];if(!next)fail('invalid phase');db.prepare('UPDATE games SET phase=? WHERE id=?').run(next,g);break;}
   case 'VOTE':host();if(s.phase!=='LAST_MAN_STANDING'||now>=s.vote_deadline)fail('vote closed');db.prepare("UPDATE games SET phase='GAME_OVER_VOTE' WHERE id=?").run(g);break;
   case 'BUY':{host();const costs={'PING-SCAN':3,SQUELCH:2,'LOCK-RELAY':4,'DEAD-DROP':3,'DARK-OPTIC':4,'PATCH-LINK':3};const cost=costs[payload.item];if(!cost||s.wallet<cost)fail('invalid purchase');
    db.prepare('UPDATE games SET wallet=wallet-? WHERE id=?').run(cost,g);db.prepare('INSERT INTO inventory VALUES(?,?,?,1) ON CONFLICT(game_id,player_id,item) DO UPDATE SET quantity=quantity+1').run(g,p.id,payload.item);break;}
   case 'SHADOW':{if(p.role!=='impostor')fail('impostor required');const costs={'GHOST-FRAME':2,'NOISE-BLEED':1,'DROP-CALL':2,DELAY:1,'BREACH-NUDGE':3};const cost=costs[payload.item];if(!cost||s.wallet<cost)fail('invalid power');db.prepare('UPDATE games SET wallet=wallet-? WHERE id=?').run(cost,g);break;}
   default:fail('unknown action');
  }
  settle(db,g,now);
  db.prepare('UPDATE games SET version=version+1 WHERE id=?').run(g);
  const result={ok:true,version:game(db,g).version,...extra};
  db.prepare('INSERT INTO events(game_id,actor,key,request_hash,type,payload,result,created) VALUES(?,?,?,?,?,?,?,?)').run(g,p.id,key,digest,type,JSON.stringify(type==='GPS'?{shared:true}:type==='SET_ORIGIN'?{configured:true}:type==='SCATTER'?extra.scatter:payload),JSON.stringify(result),now);
  db.exec('COMMIT');return result;
 }catch(e){db.exec('ROLLBACK');throw e}
}

