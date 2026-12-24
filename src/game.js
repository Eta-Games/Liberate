import {initFlow,startFlow,startSearch,startBriefing,nextStage,isStage,flowView,castVote,startBallot,ballotVote,ballotOf,settingsOf,saveSettings} from './flow.js';
import {CATALOG,KILL_COOLDOWN_MS,initPowerups,buy,use,shop as shopFor,active,setFx,shield} from './powerups.js';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash, randomUUID, randomInt } from 'node:crypto';
import { applyPhones, lobbyGps, reposition } from './gps.js';
import { signs, traits } from '../public/signs.js';
import { checkHost, drawCentralinista, pickCentralinista, loginOnPc, movePc } from './roles.js';
export const profiles = [
 ['thisMen',2,3,20,2,[0.2,0.2,0.6]],
 ['ciochins',7.5,3,20,2,[0.7,0.4,0.5]],
 ['pacciani',4.17,3,20,2,[0.3,0.6,0.8]],
 ['gnomo',5.83,3,20,2,[0.6,0.5,0.7]]
].map(([id,step_meters,tick_interval_sec,aggro_radius_m,kill_corridor_tolerance_m,w])=>({id,step_meters,tick_interval_sec,aggro_radius_m,kill_corridor_tolerance_m,signature_profile:{audio:w[0],telemetry:w[1],photo:w[2]}}));
const hash=s=>createHash('sha256').update(s).digest('hex');
export function openDB(path=':memory:'){
 const db=new DatabaseSync(path);
 db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, phase TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, vote_deadline INTEGER, base_x REAL NOT NULL, base_y REAL NOT NULL, wallet INTEGER NOT NULL DEFAULT 20, shadow_wallet INTEGER NOT NULL DEFAULT 10);
 CREATE TABLE IF NOT EXISTS outside_area(player TEXT PRIMARY KEY, since INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES games(id), role TEXT NOT NULL CHECK(role IN ('centralinista','explorer','impostor')), token_hash TEXT UNIQUE NOT NULL, alive INTEGER NOT NULL DEFAULT 1, inside_base INTEGER NOT NULL DEFAULT 0, pending INTEGER NOT NULL DEFAULT 0, x REAL, y REAL, gps_at INTEGER, ble_at INTEGER, ble_target TEXT, ble_rssi REAL, vote TEXT, name TEXT, is_admin INTEGER NOT NULL DEFAULT 0, online_at INTEGER, banned INTEGER NOT NULL DEFAULT 0, lat REAL, lon REAL, acc REAL);
 CREATE TABLE IF NOT EXISTS entities(game_id TEXT NOT NULL REFERENCES games(id), id TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, next_tick INTEGER NOT NULL, PRIMARY KEY(game_id,id));
 CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT, game_id TEXT NOT NULL REFERENCES games(id), actor TEXT NOT NULL, key TEXT NOT NULL, request_hash TEXT NOT NULL, type TEXT NOT NULL, payload TEXT NOT NULL, result TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE(game_id,actor,key));
 CREATE TABLE IF NOT EXISTS inventory(game_id TEXT NOT NULL, player_id TEXT NOT NULL, item TEXT NOT NULL, quantity INTEGER NOT NULL, PRIMARY KEY(game_id,player_id,item));
 CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, game_id TEXT NOT NULL, owner TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, created INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'proof');
 CREATE TABLE IF NOT EXISTS evidence(id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES games(id), author TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL, pinned INTEGER NOT NULL DEFAULT 0, x REAL NOT NULL DEFAULT 0, y REAL NOT NULL DEFAULT 0, created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS evidence_links(id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES games(id), a TEXT NOT NULL, b TEXT NOT NULL, relation TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS props(game_id TEXT NOT NULL REFERENCES games(id), id TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, PRIMARY KEY(game_id,id));
 CREATE TABLE IF NOT EXISTS tokens(game_id TEXT NOT NULL REFERENCES games(id), id TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, collected_by TEXT, collected_at INTEGER, PRIMARY KEY(game_id,id));
  CREATE TABLE IF NOT EXISTS streets(game_id TEXT PRIMARY KEY, origin TEXT NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS warnings(game_id TEXT, entity TEXT, player TEXT, since INTEGER, PRIMARY KEY(game_id,entity,player));
  CREATE TABLE IF NOT EXISTS room_codes(code TEXT PRIMARY KEY, game_id TEXT NOT NULL UNIQUE REFERENCES games(id), joined INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS room_invites(invite TEXT PRIMARY KEY, game_id TEXT NOT NULL UNIQUE REFERENCES games(id), joined INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS game_effects(id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES games(id), item TEXT NOT NULL, expires INTEGER NOT NULL, created INTEGER NOT NULL);
 `);
 const columns=(table)=>db.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name);
 for(const [table,column,definition] of [['games','dev_safe','INTEGER NOT NULL DEFAULT 0'],['players','name','TEXT'],['players','is_admin','INTEGER NOT NULL DEFAULT 0'],['players','online_at','INTEGER'],['players','banned','INTEGER NOT NULL DEFAULT 0'],['games','shadow_wallet','INTEGER NOT NULL DEFAULT 10'],['games','origin_lat','REAL'],['games','origin_lon','REAL'],['games','radius_m','REAL'],['games','origin_auto','INTEGER NOT NULL DEFAULT 1'],['games','token_count','INTEGER NOT NULL DEFAULT 12'],['games','prop_count','INTEGER NOT NULL DEFAULT 6'],['games','round_minutes','INTEGER NOT NULL DEFAULT 30'],['games','prop_respawn_seconds','INTEGER NOT NULL DEFAULT 120'],['games','coin_per_minute','INTEGER NOT NULL DEFAULT 1'],['games','coin_per_prop','INTEGER NOT NULL DEFAULT 2'],['games','coin_per_clue','INTEGER NOT NULL DEFAULT 1'],['games','coin_paid_minutes','INTEGER NOT NULL DEFAULT 0'],['games','host_change_deadline','INTEGER'],['games','host_change_requester','TEXT'],['games','host_change_accepted','INTEGER NOT NULL DEFAULT 0'],['games','host_change_target','TEXT'],['games','started_at','INTEGER'],['photos','shows','TEXT'],['photos','kind',"TEXT NOT NULL DEFAULT 'proof'"],['entities','next_tp','INTEGER NOT NULL DEFAULT 0'],['evidence','kind',"TEXT NOT NULL DEFAULT 'report'"],['evidence','photo_id','TEXT'],['evidence','sign','TEXT'],['props','collected_by','TEXT'],['props','available_at','INTEGER NOT NULL DEFAULT 0'],['players','lat','REAL'],['players','lon','REAL'],['players','acc','REAL'],['players','device_hash','TEXT'],['players','offline_since','INTEGER'],['players','offline_ms','INTEGER NOT NULL DEFAULT 0']]){
  if(!columns(table).includes(column))db.exec('ALTER TABLE '+table+' ADD COLUMN '+column+' '+definition);
 }
 initPowerups(db);
 initFlow(db);
 // Partite salvate con entità non più in catalogo: passano a thisMen (una sola riga per partita).
 const known=profiles.map(p=>p.id),marks=known.map(()=>'?').join();
 db.prepare(`UPDATE OR IGNORE entities SET id=? WHERE id NOT IN (${marks})`).run(known[0],...known);
 db.prepare(`DELETE FROM entities WHERE id NOT IN (${marks})`).run(...known);
 for(const g of db.prepare('SELECT id FROM games WHERE radius_m IS NULL').all())ensureProps(db,g.id);
 for(const r of db.prepare('SELECT game_id,joined FROM room_codes WHERE game_id NOT IN (SELECT game_id FROM room_invites)').all())
  db.prepare('INSERT INTO room_invites VALUES(?,?,?)').run(randomBytes(24).toString('base64url'),r.game_id,r.joined);
 db.prepare("UPDATE players SET is_admin=1 WHERE role='host' AND game_id IN (SELECT id FROM games WHERE phase='LOBBY') AND game_id IN (SELECT game_id FROM room_invites)").run();
 const playerSql=db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='players'").get()?.sql||'';
 if(!playerSql.includes('centralinista')){
  db.exec(`DROP INDEX IF EXISTS one_host; DROP INDEX IF EXISTS one_centralinista; DROP INDEX IF EXISTS one_impostor;
   ALTER TABLE players RENAME TO players_legacy;
   CREATE TABLE players(id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES games(id), role TEXT NOT NULL CHECK(role IN ('centralinista','explorer','impostor')), token_hash TEXT UNIQUE NOT NULL, alive INTEGER NOT NULL DEFAULT 1, inside_base INTEGER NOT NULL DEFAULT 0, pending INTEGER NOT NULL DEFAULT 0, x REAL, y REAL, gps_at INTEGER, ble_at INTEGER, ble_target TEXT, ble_rssi REAL, vote TEXT, name TEXT, is_admin INTEGER NOT NULL DEFAULT 0, online_at INTEGER, banned INTEGER NOT NULL DEFAULT 0, lat REAL, lon REAL, acc REAL);
   INSERT INTO players(id,game_id,role,token_hash,alive,inside_base,pending,x,y,gps_at,ble_at,ble_target,ble_rssi,vote,name,is_admin,online_at,banned,lat,lon,acc)
    SELECT id,game_id,CASE WHEN role='host' AND is_admin=1 THEN 'explorer' WHEN role='host' THEN 'centralinista' ELSE role END,token_hash,alive,inside_base,pending,x,y,gps_at,ble_at,ble_target,ble_rssi,vote,name,is_admin,online_at,banned,lat,lon,acc FROM players_legacy;
   DROP TABLE players_legacy;`);
 }
 db.exec("DROP INDEX IF EXISTS one_host; DROP INDEX IF EXISTS one_centralinista; DROP INDEX IF EXISTS one_impostor; CREATE UNIQUE INDEX one_centralinista ON players(game_id) WHERE role='centralinista' AND is_admin=0; CREATE UNIQUE INDEX one_impostor ON players(game_id) WHERE role='impostor' AND is_admin=0;");
 if(!db.prepare('PRAGMA table_info(players)').all().some(c=>c.name==='impostor'))db.exec('ALTER TABLE players ADD COLUMN impostor INTEGER NOT NULL DEFAULT 0');
 db.exec(`CREATE TRIGGER IF NOT EXISTS impostor_insert AFTER INSERT ON players WHEN NEW.role='impostor' BEGIN UPDATE players SET impostor=1 WHERE id=NEW.id; END;
  CREATE TRIGGER IF NOT EXISTS impostor_update AFTER UPDATE OF role ON players WHEN NEW.role='impostor' BEGIN UPDATE players SET impostor=1 WHERE id=NEW.id; END;
  UPDATE players SET impostor=1 WHERE role='impostor';`);
 db.prepare("UPDATE players SET role='centralinista' WHERE role='host' AND is_admin=0").run();
 db.prepare("UPDATE players SET role='explorer',name=NULL WHERE is_admin=1").run();
 return db;
}
function ensureProps(db,g){
 const insert=db.prepare('INSERT OR IGNORE INTO props(game_id,id,x,y) VALUES(?,?,?,?)');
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
export const metersBetween=(aLat,aLon,bLat,bLon)=>Math.hypot((bLon-aLon)*Math.PI/180*6371000*Math.cos(aLat*Math.PI/180),(bLat-aLat)*Math.PI/180*6371000);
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
 // Solo nei primi 2 minuti: dopo, la base non deve seguire chi si allontana.
 if(s.started_at&&now-s.started_at>120000)return;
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
 scatterPoints(nProps,{radius,minR:clear,minSep:spacing(nProps),cx,cy}).forEach((q,i)=>db.prepare('INSERT INTO props(game_id,id,x,y) VALUES(?,?,?,?)').run(g,'PROP-'+String(i+1).padStart(2,'0'),q.x,q.y));
 const ents=db.prepare('SELECT id FROM entities WHERE game_id=? ORDER BY id').all(g);
 scatterPoints(ents.length,{radius,minR:radius*.4,minSep:Math.min(15,radius/4),cx,cy}).forEach((q,i)=>db.prepare('UPDATE entities SET x=?,y=?,next_tick=? WHERE game_id=? AND id=?').run(q.x,q.y,now+10000,g,ents[i].id));
 db.prepare('UPDATE games SET radius_m=?,token_count=?,prop_count=? WHERE id=?').run(radius,nTokens,nProps,g);
 return {radius,tokens:nTokens,props:nProps,entities:ents.length};
}
export function startRound(db,g,now=Date.now(),chosen,dev){
 const s=game(db,g);
 if(s.phase!=='LOBBY')fail('La lobby è già stata avviata.');
 if(s.origin_lat==null||s.origin_lon==null)fail('Imposta il riferimento GPS prima di avviare il round.');
 const people=db.prepare('SELECT id FROM players WHERE game_id=? AND is_admin=0 AND alive=1 AND online_at>=?').all(g,now-35000);
 if(people.length<(dev?1:3))fail('Servono almeno tre telefoni collegati: Centralinista, impostore e un esploratore.');
 const requested=people.find(p=>p.id===chosen);
 const centralinista=requested||people[randomInt(people.length)];
 const others=people.filter(p=>p.id!==centralinista.id),impostor=others.length&&!(dev&&others.length===1&&dev.second!=='impostor')?others[randomInt(others.length)]:null;
 const entity=profiles.find(p=>p.id===dev?.entity)?.id||profiles[randomInt(profiles.length)].id;
 db.prepare('UPDATE games SET dev_safe=? WHERE id=?').run(dev?.safe?1:0,g);
 db.prepare('INSERT OR IGNORE INTO entities(game_id,id,x,y,next_tick) VALUES(?,?,0,0,?)').run(g,entity,now);
 db.prepare('DELETE FROM entities WHERE game_id=? AND id<>?').run(g,entity);
 db.prepare("UPDATE players SET alive=0,pending=0,inside_base=0 WHERE game_id=? AND is_admin=1").run(g);
 db.prepare("UPDATE players SET role='explorer',impostor=0,pending=0,inside_base=CASE WHEN alive=1 AND online_at>=? THEN 1 ELSE 0 END,alive=CASE WHEN alive=1 AND online_at>=? THEN 1 ELSE 0 END WHERE game_id=? AND is_admin=0").run(now-35000,now-35000,g);
 db.prepare("UPDATE players SET role='centralinista',alive=1,inside_base=1 WHERE id=?").run(centralinista.id);
 db.prepare("UPDATE players SET role='impostor' WHERE id=?").run(impostor?.id??'');
 db.prepare('DELETE FROM game_effects WHERE game_id=?').run(g);
 db.prepare('UPDATE players SET offline_ms=0 WHERE game_id=?').run(g);
 const scatterResult=scatter(db,s,{radius:s.radius_m||100,tokens:s.token_count??12,props:s.prop_count??6},now);
 db.prepare("UPDATE games SET phase='ACT1',started_at=?,coin_paid_minutes=0,shadow_wallet=10,host_change_deadline=NULL,host_change_requester=NULL,host_change_accepted=0,host_change_target=NULL WHERE id=?").run(now,g);
 startFlow(db,g,now);
 const relogin=loginOnPc(db,g,centralinista.id);
 return {...scatterResult,centralinista:centralinista.id,impostore:impostor?.id,relogin};
}
function validName(value){
 if(typeof value!=='string')throw new Error('Inserisci un nome.');
 const n=value.trim().replace(/\s+/g,' ');
 if(n.length<2||n.length>24||!/^[\p{L}\p{N} _.-]+$/u.test(n))throw new Error('Nome non valido (2-24 caratteri).');
 return n;
}
function setName(db,g,id,value){
 const n=validName(value);
 if(db.prepare('SELECT 1 FROM players WHERE game_id=? AND id<>? AND is_admin=0 AND lower(name)=lower(?)').get(g,id,n))throw new Error('Nome già utilizzato.');
 db.prepare('UPDATE players SET name=? WHERE id=? AND game_id=?').run(n,id,g);
}
export function seed(db){
 const id=randomUUID(), tokens={};
 db.prepare('INSERT INTO games(id,phase,base_x,base_y) VALUES(?,?,?,?)').run(id,'ACT1',0,0);
 for(const [name,role] of [['centralinista','centralinista'],['e1','explorer'],['e2','explorer'],['impostor','impostor']]){
  const token=randomBytes(24).toString('hex'); tokens[name]=token;
  db.prepare('INSERT INTO players(id,game_id,role,token_hash,inside_base) VALUES(?,?,?,?,?)').run(id+'-'+name,id,role,hash(token),role==='centralinista'?1:0);
 }
 tokens.host=tokens.centralinista; // Compatibilità con i vecchi token demo.
 ensureProps(db,id);
 for(const [i,p] of profiles.slice(0,1).entries()) db.prepare('INSERT INTO entities(game_id,id,x,y,next_tick) VALUES(?,?,?,?,?)').run(id,p.id,100+i*18,100+(i%3)*22,Date.now()+10000);
 return {id,tokens};
}
export function createRoom(db){
 const created=seed(db), adminToken=created.tokens.centralinista;
 db.prepare("UPDATE games SET phase='LOBBY',radius_m=100,token_count=12,prop_count=6 WHERE id=?").run(created.id);
 db.prepare("UPDATE players SET is_admin=1,role='explorer',name=NULL WHERE id=? AND game_id=?").run(created.id+'-centralinista',created.id);
 db.prepare("DELETE FROM players WHERE game_id=? AND is_admin=0").run(created.id);
 const invite=randomBytes(24).toString('base64url');
 db.prepare('INSERT INTO room_invites(invite,game_id) VALUES(?,?)').run(invite,created.id);
 return {invite,token:adminToken};
}
// Chi riapre il link dallo stesso telefono riprende il proprio giocatore, anche a partita iniziata.
function rejoin(db,g,name,device){
 const phase=game(db,g).phase;
 if(phase.startsWith('GAME_OVER')||phase==='VICTORY_TEAM')return;
 const p=db.prepare('SELECT * FROM players WHERE game_id=? AND device_hash=? AND is_admin=0 AND banned=0').get(g,hash(device));
 if(!p||(phase==='LOBBY'&&String(p.name).toLowerCase()!==name.toLowerCase()))return;
 if(p.role==='centralinista'&&db.prepare('SELECT 1 FROM players WHERE game_id=? AND is_admin=1').get(g))throw new Error('Sei il Centralinista: rientra dal PC.');
 const token=randomBytes(24).toString('hex');
 db.prepare('UPDATE players SET token_hash=? WHERE id=?').run(hash(token),p.id);
 return {token,role:p.role,gameId:g,playerId:p.id,rejoined:true};
}
export function joinRoom(db,invite,name="Giocatore",device){
 validName(name);
 if(typeof invite!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(invite))throw new Error('Link di invito non valido.');
 const room=db.prepare('SELECT * FROM room_invites WHERE invite=?').get(invite);
 if(!room)throw new Error('Invito non trovato.');
 const known=typeof device==='string'&&/^[A-Za-z0-9-]{16,64}$/.test(device)?device:null;
 const back=known&&rejoin(db,room.game_id,validName(name),known);
 if(back)return back;
 if(game(db,room.game_id).phase!=='LOBBY')throw new Error('Questo invito appartiene a un round già iniziato. Chiedi all’host PC il link di una nuova lobby.');
 const role='explorer', token=randomBytes(24).toString('hex');
 const id=room.game_id+'-'+randomUUID();
 if(db.prepare('SELECT 1 FROM players WHERE game_id=? AND is_admin=0 AND lower(name)=lower(?)').get(room.game_id,validName(name)))throw new Error('Nome già utilizzato.');
 db.prepare('INSERT INTO players(id,game_id,role,token_hash,inside_base) VALUES(?,?,?,?,0)').run(id,room.game_id,role,hash(token));
 setName(db,room.game_id,id,name);
 if(known)db.prepare('UPDATE players SET device_hash=? WHERE id=?').run(hash(known),id);
 db.prepare('UPDATE room_invites SET joined=joined+1 WHERE invite=?').run(invite);
 return {token,role};
}
export function authenticate(db,token){return typeof token==='string'?db.prepare('SELECT * FROM players WHERE token_hash=? AND banned=0').get(hash(token)):undefined}
export function segmentDistance(ax,ay,bx,by,x,y){
 const dx=bx-ax,dy=by-ay,d=dx*dx+dy*dy;
 const t=d?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/d)):0;
 return Math.hypot(x-ax-t*dx,y-ay-t*dy);
}
export const BASE_M=20;
const bleToken=p=>hash('ble:'+p.game_id+':'+p.id+':'+p.token_hash).slice(0,16);
const paid=(db,g,id,now)=>!!db.prepare("SELECT 1 FROM events WHERE game_id=? AND actor=? AND type IN ('ADD_EVIDENCE','PHOTO_PROOF') AND created>?").get(g,id,now-60000);
const fail=m=>{throw new Error(m)};
function game(db,id){return db.prepare('SELECT * FROM games WHERE id=?').get(id)||fail('game missing')}
function player(db,id,g){return db.prepare('SELECT * FROM players WHERE id=? AND game_id=?').get(id,g)||fail('player missing')}
function settle(db,g,now){
 const s=game(db,g); if(s.phase.startsWith('GAME_OVER')||s.phase==='VICTORY_TEAM')return;
 if(s.phase==='LOBBY')return;
 if(!db.prepare("SELECT 1 FROM players WHERE game_id=? AND role='centralinista' AND is_admin=0 AND alive=1").get(g)){
  db.prepare("UPDATE games SET phase='GAME_OVER_CENTRALINISTA' WHERE id=?").run(g);return;
 }
 const ps=db.prepare('SELECT * FROM players WHERE game_id=? AND is_admin=0').all(g);
 const centralinista=ps.find(p=>p.role==='centralinista');
 const explorers=ps.filter(p=>p.role==='explorer'&&p.alive);
 if(centralinista?.alive&&!explorers.length&&s.phase!=='LAST_MAN_STANDING'&&(ps.some(p=>p.role==='explorer')||s.phase!=='ACT1')){
  db.prepare("UPDATE games SET phase='LAST_MAN_STANDING',vote_deadline=? WHERE id=?").run(now+60000,g);
 }
}
export function snapshot(db,g,actor){
 const s=game(db,g), all=db.prepare('SELECT id,name,role,alive,inside_base,pending,x,y,gps_at,is_admin,banned FROM players WHERE game_id=? AND banned=0').all(g),ps=all.filter(p=>!p.is_admin);
 const rawMe=all.find(p=>p.id===actor);
 const imp=isImpostor(db,actor);
 const me=rawMe;
 const display=p=>({id:p.id,name:p.is_admin?'Host PC':p.name||p.id.split('-').at(-1),role:p.role,alive:p.alive,inside_base:p.inside_base,pending:p.pending,x:p.x,y:p.y,gps_at:p.gps_at,out_left:outLeft(p.id)});
 const outLeft=id=>{const o=db.prepare('SELECT since FROM outside_area WHERE player=?').get(id);return o?Math.max(0,Math.ceil((o.since+OUTSIDE_GRACE_MS-Date.now())/1000)):null};
 const {origin_lat,origin_lon,radius_m,origin_auto,wallet,shadow_wallet,...safeGame}=s;
 const host=me?.role==='centralinista'||(!!me?.is_admin&&s.phase==='LOBBY');
 const publicDisplay=p=>{const out=display(p);delete out.role;return out};
 const lobbyAdmin=s.phase==='LOBBY'?all.find(p=>p.is_admin):undefined;
 const activity=host?db.prepare("SELECT seq,type,payload,created FROM events WHERE game_id=? AND actor='system' ORDER BY seq DESC LIMIT 50").all(g).map(e=>{const payload=JSON.parse(e.payload);if(typeof payload.entity==='string'&&e.type.startsWith('ENTITY_'))payload.entity='Entità';delete payload.altered;if(e.type==='NOISE_BLEED')e.type='NOISE';return {...e,payload}}):undefined;
 return {flow:flowView(db,g,me?.role==='centralinista',actor),flow_settings:host?settingsOf(db,g):undefined,game:{...safeGame,origin_set:origin_lat!=null,entity_catalog:profiles.map(p=>p.id),...(host?{origin_lat,origin_lon,radius_m,origin_auto,wallet}:{}),...(imp?{shadow_wallet}:{}),...(host?{}:radius_m&&origin_lat!=null?{zone:{lat:origin_lat,lon:origin_lon,radius:radius_m,base_x:s.base_x,base_y:s.base_y}}:{})},me:me?{...display(me),role:me.is_admin?'lobby_host':me.role,is_admin:!!me.is_admin,impostor:imp,warning:!!db.prepare('SELECT 1 FROM warnings WHERE game_id=? AND player=?').get(g,actor),ble_token:bleToken(db.prepare('SELECT * FROM players WHERE id=?').get(actor))}:null,
 lobby_host:lobbyAdmin?{id:lobbyAdmin.id,name:'Host PC'}:undefined,
 players:host?ps.map(publicDisplay):ps.map(p=>({id:p.id,name:display(p).name,alive:p.alive,inside_base:p.inside_base,...(p.id===actor?display(p):{})})),
 entities:host?db.prepare('SELECT * FROM entities WHERE game_id=?').all(g).map(e=>({...e,id:'ENTITÀ'})):undefined,
 props:host?db.prepare('SELECT id,x,y,collected_by,available_at FROM props WHERE game_id=? ORDER BY id').all(g):undefined,
 props_nearby:host?undefined:nearbyProps(db,g,me),
 shop:me&&s.phase!=='LOBBY'?shopFor(db,{id:actor,role:me.role},s):undefined,
 notices:db.prepare("SELECT id,text FROM notices WHERE game_id=? AND player IN (?,'*') AND created>? ORDER BY id").all(g,actor,Date.now()-20000),
 sensed:me&&active(db,g,actor,'SENSE',Date.now())?db.prepare('SELECT x,y FROM entities WHERE game_id=?').all(g):undefined,
 monster_near:!host&&!!me&&!!me.alive&&!me.inside_base&&db.prepare('SELECT x,y,id FROM entities WHERE game_id=?').all(g).some(e=>Math.hypot(e.x-me.x,e.y-me.y)<=(profiles.find(q=>q.id===e.id)?.aggro_radius_m||0))&&s.phase!=='LOBBY',
 prop_taken:host?db.prepare("SELECT e.rowid id,p.name FROM events e JOIN players p ON p.id=e.actor WHERE e.game_id=? AND e.type='COLLECT_PROP' ORDER BY e.rowid DESC LIMIT 1").get(g):undefined,
 tokens:host?db.prepare('SELECT id,x,y,collected_by,collected_at FROM tokens WHERE game_id=? ORDER BY id').all(g):undefined,
 tokens_nearby:host?undefined:nearbyTokens(db,g,me),
 token_progress:db.prepare('SELECT COUNT(*) total,COUNT(collected_by) collected FROM tokens WHERE game_id=?').get(g),
 clashes:host?clashesOf(db,g):undefined,
 links:host?db.prepare('SELECT id,a,b,relation FROM evidence_links WHERE game_id=?').all(g):undefined,
 evidence:host?db.prepare('SELECT * FROM evidence WHERE game_id=? ORDER BY created DESC').all(g):db.prepare('SELECT * FROM evidence WHERE game_id=? AND author=? ORDER BY created DESC').all(g,actor),
 photos:host?db.prepare('SELECT id,owner,mime,created,kind FROM photos WHERE game_id=? ORDER BY created DESC LIMIT 50').all(g):db.prepare('SELECT id,mime,created,kind FROM photos WHERE game_id=? AND owner=? ORDER BY created DESC').all(g,actor),activity};
}
export const isImpostor=(db,id)=>!!db.prepare('SELECT impostor FROM players WHERE id=?').get(id)?.impostor;
// Indizi fissati che non hanno niente a che fare con ciò che si vede in una foto fissata.
function clashesOf(db,g){
 const photos=db.prepare('SELECT e.id,p.shows FROM evidence e JOIN photos p ON p.id=e.photo_id WHERE e.game_id=? AND e.pinned=1 AND p.shows IS NOT NULL').all(g);
 const signCards=db.prepare("SELECT id,sign FROM evidence e WHERE game_id=? AND pinned=1 AND kind='sign' AND NOT EXISTS(SELECT 1 FROM evidence_links l WHERE l.relation='no' AND (l.a=e.id OR l.b=e.id))").all(g);
 return signCards.filter(s=>photos.length&&!photos.some(p=>traits[p.shows]?.includes(s.sign))).map(s=>({sign:s.id,photo:photos[0].id}));
}
function nearbyTokens(db,g,me,now=Date.now()){
 if(!me||!Number.isFinite(me.x)||!me.gps_at||now-me.gps_at>15000)return [];
 return db.prepare('SELECT id,x,y FROM tokens WHERE game_id=? AND collected_by IS NULL').all(g).filter(t=>Math.hypot(t.x-me.x,t.y-me.y)<=40);
}
 function nearbyProps(db,g,me,now=Date.now()){
 if(!me||!Number.isFinite(me.x)||!me.gps_at||now-me.gps_at>15000)return [];
 return db.prepare('SELECT id,x,y,available_at FROM props WHERE game_id=? AND available_at<=?').all(g,now).filter(p=>Math.hypot(p.x-me.x,p.y-me.y)<=40);
}
export const OUTSIDE_GRACE_MS=30000;
// Il cerchio deve sempre contenere tutti i giocatori con GPS recente (tolto il margine di errore del telefono).
function assertContains(db,g,lat,lon,radius,now){
 if(lat==null||!radius)return;
 for(const q of db.prepare('SELECT name,lat,lon,acc FROM players WHERE game_id=? AND is_admin=0 AND banned=0 AND alive=1 AND lat IS NOT NULL AND gps_at>=?').all(g,now-15000))
  if(metersBetween(lat,lon,q.lat,q.lon)-(q.acc||0)>radius)fail((q.name||'Un giocatore')+' resterebbe fuori dal cerchio.');
}
export function coordinates(s,lat,lon){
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
  if(s.phase.startsWith('GAME_OVER')||s.phase==='VICTORY_TEAM')fail('game ended');
  if(!p.alive&&!p.is_admin)fail('player eliminated');
  checkHost(p,s.phase,type);
  const extra={};
  const operator=()=>{if(p.role!=='centralinista'&&!p.is_admin)fail('Centralinista o host PC richiesto')};
  const target=()=>player(db,payload.target,g);
  const place=(id,{x,y})=>{if(!Number.isFinite(x)||!Number.isFinite(y))fail('Posizione non valida.');db.prepare('UPDATE evidence SET x=?,y=? WHERE id=?').run(Math.max(0,Math.min(900,x)),Math.max(0,Math.min(650,y)),id)};
  if(['NEXT_STAGE','BRIEFING','VOTE','ADVANCE','HANDOFF'].includes(type)&&isStage(db,g,'BRIEFING','DECIDE')&&ballotOf(db,g))fail('Aspettate la fine del voto impostore.');
  switch(type){
   case 'START_BALLOT':if(p.role!=='centralinista')fail('Solo il Centralinista può avviare il voto.');startBallot(db,g,now);break;
   case 'BALLOT':extra.relogin=ballotVote(db,g,p.id,String(payload.target||''),now);break;
   case 'SET_NAME':if(p.is_admin)fail('La postazione host non ha un nome giocatore.');setName(db,g,p.id,payload.name);break;
   case 'LOBBY_SETTINGS':{
    operator();if(s.phase!=='LOBBY')fail('Le impostazioni sono bloccate dopo l’avvio.');
    const radius=Number(payload.radius),tokens=intIn(payload.tokens,12,0,200,'Numero di token'),props=intIn(payload.props,6,0,50,'Numero di prop');
    const roundMinutes=intIn(payload.roundMinutes,30,1,360,'Durata round'),propRespawn=intIn(payload.propRespawnSeconds,120,0,86400,'Ricarica prop');
    const coinMinute=intIn(payload.coinPerMinute,1,0,10000,'Monete al minuto'),coinProp=intIn(payload.coinPerProp,2,0,10000,'Monete per prop'),coinClue=intIn(payload.coinPerClue,1,0,10000,'Monete per indizio');
    if(!Number.isFinite(radius)||radius<20||radius>5000)fail('Raggio non valido (20-5000 m).');
    assertContains(db,g,s.origin_lat,s.origin_lon,radius,now);
    db.prepare('UPDATE games SET radius_m=?,token_count=?,prop_count=?,round_minutes=?,prop_respawn_seconds=?,coin_per_minute=?,coin_per_prop=?,coin_per_clue=? WHERE id=?').run(radius,tokens,props,roundMinutes,propRespawn,coinMinute,coinProp,coinClue,g);break;
   }
   case 'START_ROUND':{operator();Object.assign(extra,drawCentralinista(db,g,now));break;}
   case 'FORCE_START':{
    operator();const {relogin}=startRound(db,g,now,undefined,{entity:payload.entity,second:payload.second,safe:payload.safe!==false});extra.relogin=relogin;break;
   }
   case 'PICK_CENTRALINISTA':{const {relogin,centralinista,impostore,...scattered}=pickCentralinista(db,p,payload.target,now);extra.scatter=scattered;extra.relogin=relogin;break;}
   case 'BAN_PLAYER':{
    operator();if(s.phase!=='LOBBY')fail('Puoi bannare giocatori solo dalla prelobby.');
    const t=target();if(t.is_admin||t.role==='centralinista'||t.banned)fail('Questo giocatore non può essere bannato.');
    db.prepare('UPDATE players SET banned=1,alive=0,pending=0 WHERE id=? AND game_id=?').run(t.id,g);extra.banned=t.id;break;
   }
   case 'SET_ORIGIN':{
    operator();const {lat,lon}=payload;
    if(payload.source!=='manual'&&payload.accuracy>MAX_GPS_ACCURACY_M)fail('Posizione del PC non attendibile.');
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>89||Math.abs(lon)>180)fail('Coordinate non valide.');
    if(payload.source==='manual'&&s.origin_lat!=null)assertContains(db,g,lat,lon,s.radius_m,now);
    db.prepare('UPDATE games SET origin_lat=?,origin_lon=?,origin_auto=? WHERE id=?').run(lat,lon,payload.source==='manual'?0:1,g);
    if(s.phase==='LOBBY')extra.kicked=applyPhones(db,g,now);
    reposition(db,g);
    break;
   }
   case 'ORIGIN_AUTO':operator();db.prepare('UPDATE games SET origin_auto=? WHERE id=?').run(payload.enabled===true?1:0,g);break;
   case 'SCATTER':{operator();assertContains(db,g,s.origin_lat,s.origin_lon,Number(payload.radius),now);extra.scatter=scatter(db,s,payload,now);break}
   case 'GPS_STOP':db.prepare('UPDATE players SET x=NULL,y=NULL,gps_at=NULL,lat=NULL,lon=NULL,acc=NULL WHERE id=?').run(p.id);break;
   case 'ADD_EVIDENCE':{
    if(s.phase==='LOBBY')fail('Gli indizi si possono inviare dopo l’avvio del round.');
    const title=String(payload.title||'').trim(),description=String(payload.description||'').trim(),category=payload.category||'Osservazione';
    if(title.length<2||title.length>80||description.length>1000||!['Osservazione','Traccia','Evento','Oggetto'].includes(category))fail('Prova non valida.');
    db.prepare('INSERT INTO evidence(id,game_id,author,title,description,category,pinned,x,y,created) VALUES(?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),g,p.id,title,description,category,p.role==='centralinista'||p.is_admin?1:0,60+Math.random()*650,45+Math.random()*460,now);
    if(s.coin_per_clue&&!paid(db,g,p.id,now)){db.prepare('UPDATE games SET wallet=wallet+? WHERE id=?').run(s.coin_per_clue,g);extra.coins=s.coin_per_clue}break;
   }
   case 'PIN_EVIDENCE':case 'UNPIN_EVIDENCE':case 'MOVE_EVIDENCE':case 'DELETE_EVIDENCE':{
    operator();const e=db.prepare('SELECT * FROM evidence WHERE id=? AND game_id=?').get(payload.id,g);if(!e)fail('Prova non trovata.');
    const unlink=()=>db.prepare('DELETE FROM evidence_links WHERE game_id=? AND (a=? OR b=?)').run(g,e.id,e.id);
    if(type==='PIN_EVIDENCE'){db.prepare('UPDATE evidence SET pinned=1 WHERE id=?').run(e.id);if(payload.x!==undefined)place(e.id,payload)}
    if(type==='MOVE_EVIDENCE')place(e.id,payload);
    // Le segnalazioni tornano in lista; foto e indizi sono solo schede, quindi si eliminano.
    if(type==='DELETE_EVIDENCE'||(type==='UNPIN_EVIDENCE'&&e.kind!=='report')){unlink();db.prepare('DELETE FROM evidence WHERE id=?').run(e.id)}
    else if(type==='UNPIN_EVIDENCE'){unlink();db.prepare('UPDATE evidence SET pinned=0 WHERE id=?').run(e.id)}
    break;
   }
   case 'PIN_PHOTO':case 'ADD_SIGN':{
    operator();if(s.phase==='LOBBY')fail('Il tabellone si usa dopo l’avvio del round.');
    let title,category,photo=null,sign=null;
    if(type==='PIN_PHOTO'){
     const f=db.prepare('SELECT id,kind FROM photos WHERE id=? AND game_id=?').get(payload.photo,g);if(!f)fail('Foto non trovata.');
     photo=f.id;title=f.kind==='leak'?'Foto leak':'Foto dal campo';category='Foto';
    }else{
     const found=signs.find(q=>q.id===payload.sign);if(!found)fail('Indizio sconosciuto.');
     sign=found.id;title=found.label;category='Indizio';
    }
    const old=db.prepare('SELECT id FROM evidence WHERE game_id=? AND (photo_id=? OR sign=?)').get(g,photo,sign);
    const id=old?.id||randomUUID();
    if(!old)db.prepare('INSERT INTO evidence(id,game_id,author,title,description,category,pinned,created,kind,photo_id,sign) VALUES(?,?,?,?,?,?,1,?,?,?,?)').run(id,g,p.id,title,'',category,now,photo?'photo':'sign',photo,sign);
    place(id,payload);break;
   }
   case 'LINK_EVIDENCE':{
    operator();const {a,b,relation}=payload;
    if(!['yes','no','rel'].includes(relation)||a===b)fail('Collegamento non valido.');
    const ends=[a,b].map(id=>db.prepare('SELECT kind FROM evidence WHERE id=? AND game_id=? AND pinned=1').get(String(id),g));
    if(ends.some(q=>!q))fail('Prova non trovata.');
    if(relation!=='rel'&&ends.filter(q=>q.kind==='sign').length!==1)fail('«C’è / non c’è» collega una prova a un indizio.');
    db.prepare('DELETE FROM evidence_links WHERE game_id=? AND ((a=? AND b=?) OR (a=? AND b=?))').run(g,a,b,b,a);
    db.prepare('INSERT INTO evidence_links VALUES(?,?,?,?,?)').run(randomUUID(),g,a,b,relation);break;
   }
   case 'UNLINK_EVIDENCE':operator();db.prepare('DELETE FROM evidence_links WHERE id=? AND game_id=?').run(String(payload.id),g);break;
   case 'GPS':{
    if(s.phase==='LOBBY'&&!p.is_admin&&payload.lat!==undefined){extra.kicked=lobbyGps(db,p,payload,now);break}
    const {x,y}=payload.lat!==undefined?coordinates(s,payload.lat,payload.lon):payload;if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>1e6||Math.abs(y)>1e6)fail('invalid local coordinates');
    const raw=payload.lat!==undefined;
    db.prepare('UPDATE players SET x=?,y=?,gps_at=?,lat=?,lon=?,acc=? WHERE id=?').run(x,y,now,raw?payload.lat:null,raw?payload.lon:null,raw&&Number.isFinite(payload.accuracy)?payload.accuracy:null,p.id);
    if(raw&&p.role!=='centralinista'&&!p.is_admin&&p.inside_base)refineOrigin(db,s,g,now);
    if(p.role!=='centralinista'&&!p.is_admin&&!(Number.isFinite(payload.accuracy)&&payload.accuracy>MAX_GPS_ACCURACY_M)){
     const hits=db.prepare('SELECT id FROM tokens WHERE game_id=? AND collected_by IS NULL AND (x-?)*(x-?)+(y-?)*(y-?)<=?').all(g,x,x,y,y,TOKEN_RANGE_M*TOKEN_RANGE_M);
     for(const t of hits)db.prepare('UPDATE tokens SET collected_by=?,collected_at=? WHERE game_id=? AND id=?').run(p.id,now,g,t.id);
     if(hits.length){extra.collected=hits.map(t=>t.id);db.prepare('INSERT INTO events(game_id,actor,key,request_hash,type,payload,result,created) VALUES(?,?,?,?,?,?,?,?)').run(g,'system',randomUUID(),'system','TOKEN_COLLECTED',JSON.stringify({player:p.id,count:hits.length}),'{}',now)}
    }
    break;
   }
   case 'COLLECT_PROP':{
    if(s.phase==='LOBBY')fail('I prop si possono raccogliere dopo l’avvio del round.');
    if(p.is_admin||p.role==='centralinista')fail('Solo un esploratore può raccogliere un prop.');
    const prop=db.prepare('SELECT * FROM props WHERE game_id=? AND id=?').get(g,payload.id);
    if(!prop)fail('Prop non trovato.');if(prop.available_at>now)fail('Questo prop si sta ricaricando.');
    if(!p.gps_at||now-p.gps_at>15000||Math.hypot(p.x-prop.x,p.y-prop.y)>8)fail('Avvicinati entro 8 metri dal prop con il GPS attivo.');
    db.prepare('UPDATE props SET collected_by=?,available_at=? WHERE game_id=? AND id=?').run(p.id,now+s.prop_respawn_seconds*1000,g,payload.id);
    if(s.coin_per_prop)db.prepare('UPDATE games SET wallet=wallet+? WHERE id=?').run(s.coin_per_prop,g);
    if(isStage(db,g,'SEARCH'))db.prepare('UPDATE props SET available_at=? WHERE game_id=? AND id=?').run(Number.MAX_SAFE_INTEGER,g,payload.id);
    extra.prop=payload.id;extra.coins=s.coin_per_prop;extra.availableAt=now+s.prop_respawn_seconds*1000;break;
   }
   case 'REQUEST_CHECKIN': if(p.is_admin||!['explorer','impostor'].includes(p.role))fail('Solo un giocatore sul campo può richiedere il check-in.');db.prepare('UPDATE players SET pending=1 WHERE id=?').run(p.id);break;
   case 'APPROVE_CHECKIN':{operator();const t=target();if(!t.alive||!t.pending||!['explorer','impostor'].includes(t.role))fail('Check-in non valido.');db.prepare('UPDATE players SET inside_base=1,pending=0 WHERE id=?').run(t.id);break;}
   case 'LEAVE_BASE':if(p.is_admin)fail('La postazione host non è un giocatore.');db.prepare('UPDATE players SET inside_base=0,pending=0 WHERE id=?').run(p.id);break;
   case 'HANDOFF':{const current=db.prepare("SELECT id,alive FROM players WHERE game_id=? AND role='centralinista' AND is_admin=0").get(g);operator();if(!current)fail('Centralinista non trovato.');const t=target();if(!t.alive||!t.inside_base||t.is_admin||t.id===current.id)fail('Il giocatore deve essere vivo e confermato alla base.');
    db.prepare("UPDATE players SET role=CASE WHEN impostor=1 THEN 'impostor' ELSE 'explorer' END WHERE id=?").run(current.id);db.prepare("UPDATE players SET role='centralinista' WHERE id=?").run(t.id);extra.relogin=movePc(db,g,current.id,t.id);break;}
   case 'BLE_CONFIRM':{
    if(p.role!=='impostor')fail('impostor required');const t=payload.token?db.prepare('SELECT * FROM players WHERE game_id=? AND is_admin=0').all(g).find(q=>bleToken(q)===payload.token)||fail('Bersaglio non valido.'):target();
    const seenAt=Number.isFinite(payload.ageMs)?now-payload.ageMs:payload.observedAt;
    if(!t.alive||!(t.role==='explorer'||(t.role==='centralinista'&&s.phase==='LAST_MAN_STANDING')))fail('invalid target');
    if(t.role==='explorer'&&t.inside_base)fail('target protected');
    const others=db.prepare("SELECT * FROM players WHERE game_id=? AND alive=1 AND role IN ('centralinista','explorer') AND NOT (role='centralinista' AND inside_base=1) AND is_admin=0 AND id<>?").all(g,t.id);
    if(t.role==='explorer'&&(!t.gps_at||now-t.gps_at<0||now-t.gps_at>=15000||others.some(o=>!o.gps_at||now-o.gps_at<0||now-o.gps_at>=15000)))fail('fresh positions required');
    if(t.role==='explorer'&&others.some(o=>o.gps_at&&now-o.gps_at<15000&&t.gps_at&&now-t.gps_at<15000&&Math.hypot(o.x-t.x,o.y-t.y)<10))fail('target not isolated');
    if(payload.foreground!==true||!Number.isFinite(payload.rssi)||payload.rssi < -65||!Number.isFinite(seenAt)||now-seenAt<0||now-seenAt>5000)fail('invalid BLE evidence');
    if(t.role==='explorer'&&active(db,g,p.id,'COOLDOWN',now))fail('Devi aspettare prima di uccidere di nuovo.');
    setFx(db,g,p.id,'COOLDOWN',now+KILL_COOLDOWN_MS);
    if(shield(db,g,t.id,now)){db.prepare('INSERT INTO notices(game_id,player,text,created) VALUES(?,?,?,?)').run(g,p.id,'👼 Uccisione respinta.',now);break;}
    if(t.role==='centralinista'){if(payload.arrived!==true)fail('arrival required');db.prepare("UPDATE games SET phase='GAME_OVER_IMPOSTOR' WHERE id=?").run(g);}
    db.prepare('UPDATE players SET alive=0,inside_base=0 WHERE id=?').run(t.id);break;
   }
   case 'ARRIVE':{
    if(p.role!=='impostor'||s.phase!=='LAST_MAN_STANDING'||now>=s.vote_deadline)fail('Non disponibile.');
    if(!p.gps_at||now-p.gps_at>15000||Math.hypot(p.x-s.base_x,p.y-s.base_y)>BASE_M)fail('Non sei ancora alla base.');
    db.prepare("UPDATE games SET phase='GAME_OVER_IMPOSTOR' WHERE id=?").run(g);break;
   }
   case 'ADVANCE':{operator();const next={ACT1:'ACT2',ACT2:'ACT3'}[s.phase];if(!next)fail('invalid phase');db.prepare('UPDATE games SET phase=? WHERE id=?').run(next,g);startSearch(db,g,now);break;}
   case 'NEXT_STAGE':{operator();if(!isStage(db,g,'BRIEFING','DECIDE'))fail('Non c’è un briefing in corso.');if(s.phase==='ACT3'&&isStage(db,g,'DECIDE'))fail('È l’ultima decisione: votate.');nextStage(db,g,now);break;}
   case 'BRIEFING':operator();startBriefing(db,g,payload.mode,now);break;
   case 'FLOW_SETTINGS':operator();saveSettings(db,g,payload);break;
   case 'VOTE':{
    operator();if(!['ACT3','LAST_MAN_STANDING'].includes(s.phase)&&!isStage(db,g,'BRIEFING','DECIDE'))fail('Si vota durante un briefing, nell’Atto III o in Last Man Standing.');
    if(s.phase==='LAST_MAN_STANDING'&&now>=s.vote_deadline)fail('Tempo per il voto scaduto.');
    if(p.role!=='centralinista'&&!p.is_admin)fail('Solo il Centralinista può votare.');
    Object.assign(extra,castVote(db,g,payload,now));break;
   }
   case 'BUY':buy(db,p,s,payload.item,payload.inCall===true,payload.target,now);break;
   case 'USE':use(db,p,s,payload,now);break;
   case 'SHADOW':{if(!p.alive||!isImpostor(db,p.id))fail('impostor required');const costs={'GHOST-FRAME':2,'NOISE-BLEED':1,'DROP-CALL':2,DELAY:1,'BREACH-NUDGE':3};const cost=costs[payload.item];if(!cost||s.shadow_wallet<cost)fail('Budget ombra insufficiente.');db.prepare('UPDATE games SET shadow_wallet=shadow_wallet-? WHERE id=?').run(cost,g);extra.shadow_wallet=s.shadow_wallet-cost;
    if(payload.item==='GHOST-FRAME'||payload.item==='DELAY')db.prepare('INSERT INTO game_effects(id,game_id,item,expires,created) VALUES(?,?,?,?,?)').run(randomUUID(),g,payload.item,now+(payload.item==='GHOST-FRAME'?120000:30000),now);
    if(payload.item==='NOISE-BLEED')db.prepare('INSERT INTO events(game_id,actor,key,request_hash,type,payload,result,created) VALUES(?,?,?,?,?,?,?,?)').run(g,'system',randomUUID(),'system','NOISE_BLEED',JSON.stringify({intensity:45}),'{}',now);
    if(payload.item==='BREACH-NUDGE')db.prepare('UPDATE entities SET next_tick=MIN(next_tick,?) WHERE game_id=?').run(now,g);
    break;}
   default:fail('unknown action');
  }
  settle(db,g,now);
  db.prepare('UPDATE games SET version=version+1 WHERE id=?').run(g);
  const result={ok:true,version:game(db,g).version,...extra};
  db.prepare('INSERT INTO events(game_id,actor,key,request_hash,type,payload,result,created) VALUES(?,?,?,?,?,?,?,?)').run(g,p.id,key,digest,type,JSON.stringify(type==='GPS'?{shared:true}:type==='SET_ORIGIN'?{configured:true}:type==='SCATTER'?extra.scatter:payload),JSON.stringify(result),now);
  db.exec('COMMIT');return result;
 }catch(e){db.exec('ROLLBACK');throw e}
}

