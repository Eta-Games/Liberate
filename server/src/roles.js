import {randomInt,randomBytes} from 'node:crypto';
import {startRound} from './game.js';
const phones=(db,g,now)=>db.prepare('SELECT id FROM players WHERE game_id=? AND is_admin=0 AND alive=1 AND online_at>=?').all(g,now-35000);
const host=(db,g)=>db.prepare('SELECT id,token_hash FROM players WHERE game_id=? AND is_admin=1').get(g);
const token=(db,id)=>db.prepare('SELECT token_hash FROM players WHERE id=?').get(id).token_hash;
const setToken=(db,id,hash)=>db.prepare('UPDATE players SET token_hash=? WHERE id=?').run(hash,id);
const clearGps=(db,id)=>db.prepare('UPDATE players SET x=NULL,y=NULL,gps_at=NULL,lat=NULL,lon=NULL,acc=NULL WHERE id=?').run(id);
export function checkHost(p,phase,type){
 if(p.is_admin&&phase!=='LOBBY'&&type!=='GPS_STOP')throw new Error('L’host serve solo per le impostazioni.');
}
export function drawCentralinista(db,g,now){
 const s=db.prepare('SELECT * FROM games WHERE id=?').get(g),people=phones(db,g,now);
 if(s.phase!=='LOBBY')throw new Error('La lobby è già stata avviata.');
 if(s.origin_lat==null)throw new Error('Imposta il riferimento GPS prima di avviare il round.');
 if(people.length<3)throw new Error('Servono almeno tre telefoni collegati.');
 const centralinista=people[randomInt(people.length)].id;
 db.prepare('UPDATE games SET host_change_target=? WHERE id=?').run(centralinista,g);
 return {centralinista};
}
export function pickCentralinista(db,p,target,now){
 const s=db.prepare('SELECT * FROM games WHERE id=?').get(p.game_id);
 if(!p.is_admin||!s.host_change_target)throw new Error('Nessuna scelta in corso.');
 if(!phones(db,p.game_id,now).some(x=>x.id===target))throw new Error('Giocatore non disponibile.');
 return startRound(db,p.game_id,now,target);
}
export function loginOnPc(db,g,centralinista){
 const pc=host(db,g);
 if(!pc)return [];
 const phone=token(db,centralinista);
 setToken(db,pc.id,randomBytes(32).toString('hex'));
 setToken(db,centralinista,pc.token_hash);
 setToken(db,pc.id,phone);
 clearGps(db,centralinista);
 return [pc.id,centralinista];
}
export function movePc(db,g,current,target){
 const parked=host(db,g);
 if(!parked)return [];
 const pc=token(db,current),phone=token(db,target);
 setToken(db,parked.id,randomBytes(32).toString('hex'));
 setToken(db,target,randomBytes(32).toString('hex'));
 setToken(db,current,parked.token_hash);
 setToken(db,target,pc);
 setToken(db,parked.id,phone);
 clearGps(db,target);
 return [current,target,parked.id];
}
