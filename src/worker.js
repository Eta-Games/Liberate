import {shield} from './powerups.js';
import {runner,dwarf} from './entities.js';
import {stalked,dropStalk,smoke} from './pacciani.js';
import {flowOf,isPaused} from './flow.js';
import {graphFor,snap,route,walk} from './streets.js';
import { profiles, segmentDistance } from './game.js';
import { teleportPoint, teleportDelay } from './thismen.js';
import { fog } from './fog.js';
export function initWorker(db){db.exec('CREATE TABLE IF NOT EXISTS warnings(game_id TEXT, entity TEXT, player TEXT, since INTEGER, PRIMARY KEY(game_id,entity,player))')}
function leakSvg(profile,ghost=false){
 // thisMen in foto è solo nebbia, Ciochins è una figura che corre.
 const mist=profile?.id==='thisMen';
 const level=profile?.signature_profile?.photo??.3,eye=10+Math.round(level*28),shade=28+Math.round(level*30);
 const second=ghost?'<path d="M301 274 Q311 131 345 94 Q378 127 387 274Z" fill="#91a29a" opacity=".32"/><circle cx="356" cy="153" r="5" fill="#cfb7a0"/>':'';
 return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="480" viewBox="0 0 720 480"><defs><radialGradient id="v"><stop stop-color="#48504b"/><stop offset="1" stop-color="#080a0b"/></radialGradient><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".72" numOctaves="2" seed="${Math.round(level*99)}"/><feColorMatrix values=".45 0 0 0 .1 .45 0 0 0 .08 .45 0 0 0 .07 0 0 0 .22 0"/></filter></defs><rect width="720" height="480" fill="url(#v)"/>${profile?.id==='gnomo'?dwarf(720,480):profile?.id==='pacciani'?smoke(720,480):profile?.id==='ciochins'?runner(720,480):mist?fog(720,480):`<path d="M238 480 Q247 318 278 248 Q282 188 324 146 L302 104 339 122 360 61 384 122 420 104 397 150 Q438 197 438 249 Q471 324 480 480Z" fill="#${shade}${shade}${shade}"/><ellipse cx="${360-eye}" cy="190" rx="8" ry="4" fill="#c7957b"/><ellipse cx="${360+eye}" cy="190" rx="8" ry="4" fill="#c7957b"/>`}${second}<rect width="720" height="480" filter="url(#grain)" opacity=".58"/><rect x="12" y="12" width="696" height="456" fill="none" stroke="#d5c6a0" stroke-opacity=".16" stroke-width="10"/></svg>`;
}
// Protezione per chi perde il segnale: in totale 3 minuti a partita, per non poterla sfruttare all'infinito.
export const RECONNECT_GRACE_MS=180000;
export function tick(db,now=Date.now()){
 db.exec('BEGIN IMMEDIATE');
 try{
  const log=(g,type,payload)=>{db.prepare('INSERT INTO events(game_id,actor,key,request_hash,type,payload,result,created) VALUES(?,?,?,?,?,?,?,?)').run(g,'system',crypto.randomUUID(),'system',type,JSON.stringify(payload),'{}',now);db.prepare('UPDATE games SET version=version+1 WHERE id=?').run(g)};
  for(const g of db.prepare("SELECT * FROM games WHERE phase NOT LIKE 'GAME_OVER%' AND phase<>'VICTORY_TEAM'").all()){
   if(g.phase==='LOBBY'){
    continue;
   }
   const elapsedMinutes=g.started_at?Math.floor((now-g.started_at)/60000):0;
   const paidMinutes=g.round_minutes&&!flowOf(db,g.id)?Math.min(elapsedMinutes,g.round_minutes):elapsedMinutes;
   if(paidMinutes>(g.coin_paid_minutes||0)){
    const earned=(paidMinutes-(g.coin_paid_minutes||0))*g.coin_per_minute;
    db.prepare('UPDATE games SET wallet=wallet+?,coin_paid_minutes=? WHERE id=?').run(earned,paidMinutes,g.id);
    if(earned)log(g.id,'COIN_MINUTE',{minutes:paidMinutes-(g.coin_paid_minutes||0),coins:earned});
   }
   if(['ACT1','ACT2'].includes(g.phase)){
    const leak=db.prepare("SELECT created FROM photos WHERE game_id=? AND kind='leak' ORDER BY created DESC LIMIT 1").get(g.id);
    if(!leak||now-leak.created>=90000){
     const active=db.prepare('SELECT id FROM entities WHERE game_id=? LIMIT 1').get(g.id),profile=profiles.find(q=>q.id===active?.id);
     if(profile){const ghost=!!db.prepare("SELECT 1 FROM game_effects WHERE game_id=? AND item='GHOST-FRAME' AND expires>? LIMIT 1").get(g.id,now);
      db.prepare('INSERT INTO photos(id,game_id,owner,mime,data,created,kind) VALUES(?,?,?,?,?,?,?)').run(crypto.randomUUID(),g.id,'system','image/svg+xml',Buffer.from(leakSvg(profile,ghost)),now,'leak');
      log(g.id,'PHOTO_LEAK',{altered:ghost});
     }
    }
   }
   db.prepare('DELETE FROM game_effects WHERE game_id=? AND expires<=?').run(g.id,now);
   if(g.started_at&&g.round_minutes&&now>=g.started_at+g.round_minutes*60000&&!flowOf(db,g.id)){
    db.prepare("UPDATE games SET phase='GAME_OVER_TIME' WHERE id=?").run(g.id);log(g.id,'ROUND_TIMEOUT',{minutes:g.round_minutes});continue;
   }
   if(g.phase==='LAST_MAN_STANDING'&&now>=g.vote_deadline){db.prepare("UPDATE games SET phase='GAME_OVER_VOTE' WHERE id=?").run(g.id);log(g.id,'VOTE_TIMEOUT',{});continue}
   const away=new Set(db.prepare('SELECT id FROM players WHERE game_id=? AND alive=1 AND offline_since IS NOT NULL AND offline_ms<?').all(g.id,RECONNECT_GRACE_MS).map(q=>q.id));
   for(const id of away){
    db.prepare('UPDATE players SET offline_ms=offline_ms+1000 WHERE id=?').run(id);
    db.prepare('DELETE FROM outside_area WHERE player=?').run(id);
    db.prepare('DELETE FROM warnings WHERE game_id=? AND player=?').run(g.id,id);
   }
   for(const e of isPaused(db,g.id)?[]:db.prepare('SELECT * FROM entities WHERE game_id=? AND next_tick<=?').all(g.id,now)){
    const p=profiles.find(x=>x.id===e.id);if(!p)continue;
    const candidates=db.prepare("SELECT * FROM players WHERE game_id=? AND alive=1 AND is_admin=0 AND role IN ('centralinista','explorer') AND (gps_at BETWEEN ? AND ? OR (role='centralinista' AND inside_base=1))").all(g.id,now-15000,now).filter(t=>!away.has(t.id));
    const dist=t=>Math.hypot(t.x-e.x,t.y-e.y);
    const exposed=candidates.filter(t=>!t.inside_base&&Number.isFinite(t.x));
    const mist=e.id==='thisMen';
    // Teletrasporto solo quando non sta già braccando qualcuno.
    if(mist&&now>=e.next_tp&&!exposed.some(t=>dist(t)<=p.aggro_radius_m)){
     let q=e.next_tp?teleportPoint({players:exposed,terror:p.aggro_radius_m,radius:g.radius_m||100,cx:g.base_x,cy:g.base_y}):null;
     const roads=q&&graphFor(db,g);if(roads){const r=snap(roads,q);q=exposed.every(t=>Math.hypot(t.x-r.x,t.y-r.y)>p.aggro_radius_m)?{x:r.x,y:r.y}:null}
     db.prepare('UPDATE entities SET x=?,y=?,next_tick=?,next_tp=? WHERE game_id=? AND id=?').run(q?.x??e.x,q?.y??e.y,now+p.tick_interval_sec*1000,now+teleportDelay(),g.id,e.id);
     db.prepare('DELETE FROM warnings WHERE game_id=? AND entity=?').run(g.id,e.id);
     continue;
    }
    const nearest=e.id==='pacciani'?stalked(db,g.id,exposed,dist,p.aggro_radius_m,now):exposed.filter(t=>mist||dist(t)<=p.aggro_radius_m).sort((a,b)=>dist(a)-dist(b))[0];
    const dest=nearest||{x:g.base_x,y:g.base_y};const d=Math.hypot(dest.x-e.x,dest.y-e.y);
    const ratio=d?Math.min(p.step_meters,d)/d:0;
    const roads=graphFor(db,g),move=roads?walk(route(roads,e,dest),p.step_meters):{points:[e,{x:e.x+(dest.x-e.x)*ratio,y:e.y+(dest.y-e.y)*ratio}]};
    const {x,y}=move.points.at(-1);
    // Dalla strada ti prende se è arrivata al punto più vicino a te e sei a portata.
    const caught=(px,py)=>move.points.some((b,i)=>i&&segmentDistance(move.points[i-1].x,move.points[i-1].y,b.x,b.y,px,py)<=p.kill_corridor_tolerance_m)||(move.arrived&&Math.hypot(x-px,y-py)<=10);
    db.prepare('UPDATE entities SET x=?,y=?,next_tick=? WHERE game_id=? AND id=?').run(x,y,now+p.tick_interval_sec*1000,g.id,e.id);
    for(const t of candidates){
     const breach=t.inside_base&&t.role==='centralinista'&&caught(g.base_x,g.base_y);
     const hit=!t.inside_base&&caught(t.x,t.y);
     if(!hit&&!breach){db.prepare('DELETE FROM warnings WHERE game_id=? AND entity=? AND player=?').run(g.id,e.id,t.id);continue}
     const w=db.prepare('SELECT since FROM warnings WHERE game_id=? AND entity=? AND player=?').get(g.id,e.id,t.id);
     if(!w){db.prepare('INSERT INTO warnings VALUES(?,?,?,?)').run(g.id,e.id,t.id,now);log(g.id,'ENTITY_WARNING',{entity:e.id,target:t.id});continue}
     if(now-w.since>=p.tick_interval_sec*1000){
      if(shield(db,g.id,t.id,now)){dropStalk(db,g.id);db.prepare('UPDATE entities SET next_tick=? WHERE game_id=?').run(now+20000,g.id);db.prepare('DELETE FROM warnings WHERE game_id=? AND player=?').run(g.id,t.id)}
      else if(!g.dev_safe){db.prepare('UPDATE players SET alive=0,inside_base=0 WHERE id=?').run(t.id);log(g.id,'ENTITY_ELIMINATION',{entity:e.id,target:t.id});}
     }
    }
   }
   // Fuori dal cerchio: avviso, poi eliminazione. Spegnere il GPS non ferma il conto.
   for(const t of g.dev_safe?[]:db.prepare("SELECT * FROM players WHERE game_id=? AND alive=1 AND is_admin=0 AND role<>'centralinista'").all(g.id)){
    if(away.has(t.id))continue;
    const o=db.prepare('SELECT since FROM outside_area WHERE player=?').get(t.id);
    const fresh=t.gps_at&&now-t.gps_at<=15000&&Number.isFinite(t.x);
    const far=fresh?Math.hypot(t.x-g.base_x,t.y-g.base_y)-(t.acc||0):0;
    if(t.inside_base){if(far>20)db.prepare('UPDATE players SET inside_base=0,pending=0 WHERE id=?').run(t.id);else{db.prepare('DELETE FROM outside_area WHERE player=?').run(t.id);continue}}
    if(fresh&&far<=g.radius_m){if(o)db.prepare('DELETE FROM outside_area WHERE player=?').run(t.id);continue}
    if(!o){if(g.radius_m){db.prepare('INSERT INTO outside_area VALUES(?,?)').run(t.id,now);log(g.id,'OUT_OF_AREA',{target:t.id})}continue}
    if(now-o.since>=30000){db.prepare('UPDATE players SET alive=0,inside_base=0 WHERE id=?').run(t.id);db.prepare('DELETE FROM outside_area WHERE player=?').run(t.id);log(g.id,'OUT_OF_AREA_ELIMINATION',{target:t.id})}
   }
   const ps=db.prepare('SELECT * FROM players WHERE game_id=? AND is_admin=0').all(g.id),centralinista=ps.find(p=>p.role==='centralinista');
   if(!centralinista?.alive){db.prepare("UPDATE games SET phase='GAME_OVER_CENTRALINISTA' WHERE id=?").run(g.id);log(g.id,'GAME_OVER_CENTRALINISTA',{})}
   else if(!ps.some(p=>p.alive&&p.role==='explorer')&&g.phase!=='LAST_MAN_STANDING'&&(ps.some(p=>p.role==='explorer')||g.phase!=='ACT1')){db.prepare("UPDATE games SET phase='LAST_MAN_STANDING',vote_deadline=? WHERE id=?").run(now+60000,g.id);log(g.id,'LAST_MAN_STANDING',{})}
  }
  db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
}
