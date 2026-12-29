import {randomUUID} from 'node:crypto';
import {MAX_GPS_ACCURACY_M,coordinates,metersBetween} from './game.js';
const MAX_PHONE_GAP_M=50,FRESH_MS=60000,MIN_MOVE_M=15;
const gap=(a,b)=>metersBetween(a.lat,a.lon,b.lat,b.lon);
const read=(db,g)=>db.prepare('SELECT * FROM games WHERE id=?').get(g);
function average(phones){
 let w=0,lat=0,lon=0;
 for(const p of phones){const k=1/Math.max(3,p.acc)**2;w+=k;lat+=k*p.lat;lon+=k*p.lon}
 return {lat:lat/w,lon:lon/w};
}
export function reposition(db,g){
 const s=read(db,g);
 for(const p of db.prepare('SELECT id,lat,lon FROM players WHERE game_id=? AND lat IS NOT NULL').all(g)){
  const c=coordinates(s,p.lat,p.lon);
  db.prepare('UPDATE players SET x=?,y=? WHERE id=?').run(c.x,c.y,p.id);
 }
}
export function applyPhones(db,g,now){
 const phones=db.prepare('SELECT id,lat,lon,acc FROM players WHERE game_id=? AND is_admin=0 AND banned=0 AND lat IS NOT NULL AND acc<=? AND gps_at>=? ORDER BY rowid').all(g,MAX_GPS_ACCURACY_M,now-FRESH_MS);
 if(!phones.length)return [];
 const best=phones.map(a=>phones.filter(b=>gap(a,b)<=MAX_PHONE_GAP_M)).reduce((a,b)=>b.length>a.length?b:a);
 const others=phones.filter(p=>!best.includes(p));
 const kicked=best.length>1&&best.length>others.length?others.map(p=>p.id):[];
 for(const id of kicked)db.prepare('UPDATE players SET banned=1,alive=0,name=NULL,x=NULL,y=NULL,gps_at=NULL,lat=NULL,lon=NULL,acc=NULL WHERE id=?').run(id);
 const s=read(db,g),base=average(best);
 if(s.origin_lat==null||(s.origin_auto&&metersBetween(s.origin_lat,s.origin_lon,base.lat,base.lon)>MIN_MOVE_M)){
  db.prepare('UPDATE games SET origin_lat=?,origin_lon=? WHERE id=?').run(base.lat,base.lon,g);
  db.prepare('INSERT INTO events(game_id,actor,key,request_hash,type,payload,result,created) VALUES(?,?,?,?,?,?,?,?)').run(g,'system',randomUUID(),'system','ORIGIN_CORRECTED',JSON.stringify({meters:s.origin_lat==null?0:Math.round(metersBetween(s.origin_lat,s.origin_lon,base.lat,base.lon)),players:best.length}),'{}',now);
 }
 reposition(db,g);
 return kicked;
}
export function lobbyGps(db,p,{lat,lon,accuracy},now){
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw new Error('Coordinate non valide.');
 db.prepare('UPDATE players SET gps_at=?,lat=?,lon=?,acc=? WHERE id=?').run(now,lat,lon,Number.isFinite(accuracy)?accuracy:null,p.id);
 const kicked=applyPhones(db,p.game_id,now);
 roughBase(db,p.game_id,now);
 if(read(db,p.game_id).origin_lat!=null)reposition(db,p.game_id);
 return kicked;
}
function roughBase(db,g,now){
 if(read(db,g).origin_lat!=null)return;
 const p=db.prepare('SELECT lat,lon FROM players WHERE game_id=? AND is_admin=0 AND banned=0 AND lat IS NOT NULL AND acc<=75 AND gps_at>=? ORDER BY acc').get(g,now-FRESH_MS);
 if(p)db.prepare('UPDATE games SET origin_lat=?,origin_lon=? WHERE id=?').run(p.lat,p.lon,g);
}
