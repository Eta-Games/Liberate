import {randomInt} from 'node:crypto';
import {startRound} from './game.js';
const PICK_MS=60000;
const phones=(db,g,now)=>db.prepare('SELECT id FROM players WHERE game_id=? AND is_admin=0 AND alive=1 AND online_at>=?').all(g,now-35000);
export function checkHost(p,phase){
 if(p.is_admin&&phase!=='LOBBY')throw new Error('L’host serve solo per le impostazioni.');
}
export function drawCentralinista(db,g,now){
 const s=db.prepare('SELECT * FROM games WHERE id=?').get(g),people=phones(db,g,now);
 if(s.phase!=='LOBBY'||s.host_change_deadline)throw new Error('La partita è già in avvio.');
 if(s.origin_lat==null)throw new Error('Imposta il riferimento GPS prima di avviare il round.');
 if(people.length<3)throw new Error('Servono almeno tre telefoni collegati.');
 const centralinista=people[randomInt(people.length)].id;
 db.prepare('UPDATE games SET host_change_deadline=?,host_change_target=? WHERE id=?').run(now+PICK_MS,centralinista,g);
 return {centralinista};
}
export function pickCentralinista(db,p,target,now){
 const s=db.prepare('SELECT * FROM games WHERE id=?').get(p.game_id);
 if(p.is_admin||s.phase!=='LOBBY'||!s.host_change_deadline)throw new Error('Nessuna scelta in corso.');
 if(!phones(db,p.game_id,now).some(x=>x.id===target))throw new Error('Giocatore non disponibile.');
 return startRound(db,p.game_id,now,target);
}
export function expirePick(db,g,now){
 if(!g.host_change_deadline||now<g.host_change_deadline)return;
 if(phones(db,g.id,now).length>=3)startRound(db,g.id,now,g.host_change_target);
 else db.prepare('UPDATE games SET host_change_deadline=NULL,host_change_target=NULL WHERE id=?').run(g.id);
}
export function replaceCentralinista(db,g){
 const current=db.prepare("SELECT id,alive FROM players WHERE game_id=? AND role='centralinista' AND is_admin=0").get(g);
 if(!current||current.alive)return;
 const people=db.prepare("SELECT id FROM players WHERE game_id=? AND role='explorer' AND is_admin=0 AND alive=1 AND inside_base=1").all(g);
 if(!people.length)return;
 db.prepare("UPDATE players SET role='explorer' WHERE id=?").run(current.id);
 db.prepare("UPDATE players SET role='centralinista' WHERE id=?").run(people[randomInt(people.length)].id);
}
export function centralInfo(db,g){
 return db.prepare("SELECT name FROM players WHERE game_id=? AND role='centralinista' AND is_admin=0").get(g);
}
