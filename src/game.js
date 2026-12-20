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
 CREATE TABLE IF NOT EXISTS room_codes(code TEXT PRIMARY KEY, game_id TEXT NOT NULL UNIQUE REFERENCES games(id), joined INTEGER NOT NULL DEFAULT 0);
 `);
 return db;
}
export function seed(db){
 const id=randomUUID(), tokens={};
 db.prepare('INSERT INTO games(id,phase,base_x,base_y) VALUES(?,?,?,?)').run(id,'ACT1',0,0);
 for(const [name,role] of [['host','host'],['e1','explorer'],['e2','explorer'],['impostor','impostor']]){
  const token=randomBytes(24).toString('hex'); tokens[name]=token;
  db.prepare('INSERT INTO players(id,game_id,role,token_hash,inside_base) VALUES(?,?,?,?,?)').run(id+'-'+name,id,role,hash(token),role==='host'?1:0);
 }
 for(const p of profiles) db.prepare('INSERT INTO entities VALUES(?,?,?,?,?)').run(id,p.id,100,100,Date.now()+10000);
 return {id,tokens};
}
export function createRoom(db,digits=9){
 if(digits!==4&&digits!==9)throw new Error('Scegli un codice di 4 o 9 cifre.');
 const created=seed(db), hostToken=created.tokens.host;
 db.prepare("DELETE FROM players WHERE game_id=? AND role<>'host'").run(created.id);
 let code;
 do{code=String(Number(randomBytes(4).readUInt32BE(0))%10**digits).padStart(digits,'0')}while(db.prepare('SELECT 1 FROM room_codes WHERE code=?').get(code));
 db.prepare('INSERT INTO room_codes(code,game_id) VALUES(?,?)').run(code,created.id);
 return {code,token:hostToken};
}
export function joinRoom(db,code){
 if(typeof code!=='string'||!/^\d{4}(?:\d{5})?$/.test(code))throw new Error('Inserisci il codice di 4 o 9 cifre.');
 const room=db.prepare('SELECT * FROM room_codes WHERE code=?').get(code);
 if(!room)throw new Error('Codice stanza non valido.');
 const role=room.joined===2?'impostor':'explorer', token=randomBytes(24).toString('hex');
 db.prepare('INSERT INTO players(id,game_id,role,token_hash,inside_base) VALUES(?,?,?,?,0)').run(room.game_id+'-'+randomUUID(),room.game_id,role,hash(token));
 db.prepare('UPDATE room_codes SET joined=joined+1 WHERE code=?').run(code);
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
 if(host?.alive&&!explorers.length&&s.phase!=='LAST_MAN_STANDING'){
  db.prepare("UPDATE games SET phase='LAST_MAN_STANDING',vote_deadline=? WHERE id=?").run(now+60000,g);
 }
}
export function snapshot(db,g,actor){
 const s=game(db,g), ps=db.prepare('SELECT id,role,alive,inside_base,pending,x,y FROM players WHERE game_id=?').all(g);
 const me=ps.find(p=>p.id===actor);
 return {game:s,me,players:me?.role==='host'?ps:ps.map(p=>({id:p.id,alive:p.alive,inside_base:p.inside_base,...(p.id===actor?{role:p.role,x:p.x,y:p.y}: {})})),
 entities:me?.role==='host'?db.prepare('SELECT * FROM entities WHERE game_id=?').all(g):undefined};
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
  const host=()=>{if(p.role!=='host')fail('host required')};
  const target=()=>player(db,payload.target,g);
  switch(type){
   case 'GPS':{
    const {x,y}=payload;if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>1e6||Math.abs(y)>1e6)fail('invalid local coordinates');
    db.prepare('UPDATE players SET x=?,y=?,gps_at=? WHERE id=?').run(x,y,now,p.id);break;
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
  const result={ok:true,version:game(db,g).version};
  db.prepare('INSERT INTO events(game_id,actor,key,request_hash,type,payload,result,created) VALUES(?,?,?,?,?,?,?,?)').run(g,p.id,key,digest,type,JSON.stringify(payload),JSON.stringify(result),now);
  db.exec('COMMIT');return result;
 }catch(e){db.exec('ROLLBACK');throw e}
}

