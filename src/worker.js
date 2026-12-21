import { profiles, segmentDistance, startRound } from './game.js';
export function initWorker(db){db.exec('CREATE TABLE IF NOT EXISTS warnings(game_id TEXT, entity TEXT, player TEXT, since INTEGER, PRIMARY KEY(game_id,entity,player))')}
export function tick(db,now=Date.now()){
 db.exec('BEGIN IMMEDIATE');
 try{
  const log=(g,type,payload)=>{db.prepare('INSERT INTO events(game_id,actor,key,request_hash,type,payload,result,created) VALUES(?,?,?,?,?,?,?,?)').run(g,'system',crypto.randomUUID(),'system',type,JSON.stringify(payload),'{}',now);db.prepare('UPDATE games SET version=version+1 WHERE id=?').run(g)};
  for(const g of db.prepare("SELECT * FROM games WHERE phase NOT LIKE 'GAME_OVER%'").all()){
   if(g.phase==='LOBBY'){
    const players=db.prepare('SELECT COUNT(*) n FROM players WHERE game_id=? AND is_admin=0 AND alive=1 AND online_at>=?').get(g.id,now-35000).n;
    if(g.host_change_deadline&&now>=g.host_change_deadline&&g.origin_lat!=null&&players>=3)startRound(db,g.id,now);
    continue;
   }
   const elapsedMinutes=g.started_at?Math.floor((now-g.started_at)/60000):0;
   const paidMinutes=g.round_minutes?Math.min(elapsedMinutes,g.round_minutes):elapsedMinutes;
   if(paidMinutes>(g.coin_paid_minutes||0)){
    const earned=(paidMinutes-(g.coin_paid_minutes||0))*g.coin_per_minute;
    db.prepare('UPDATE games SET wallet=wallet+?,coin_paid_minutes=? WHERE id=?').run(earned,paidMinutes,g.id);
    if(earned)log(g.id,'COIN_MINUTE',{minutes:paidMinutes-(g.coin_paid_minutes||0),coins:earned});
   }
   if(g.started_at&&g.round_minutes&&now>=g.started_at+g.round_minutes*60000){
    db.prepare("UPDATE games SET phase='GAME_OVER_TIME' WHERE id=?").run(g.id);log(g.id,'ROUND_TIMEOUT',{minutes:g.round_minutes});continue;
   }
   if(g.phase==='LAST_MAN_STANDING'&&now>=g.vote_deadline){db.prepare("UPDATE games SET phase='GAME_OVER_VOTE' WHERE id=?").run(g.id);log(g.id,'VOTE_TIMEOUT',{});continue}
   for(const e of db.prepare('SELECT * FROM entities WHERE game_id=? AND next_tick<=?').all(g.id,now)){
    const p=profiles.find(x=>x.id===e.id);
    const candidates=db.prepare("SELECT * FROM players WHERE game_id=? AND alive=1 AND role IN ('host','explorer') AND gps_at BETWEEN ? AND ?").all(g.id,now-15000,now);
    const dist=t=>Math.hypot(t.x-e.x,t.y-e.y);
    const nearest=candidates.filter(t=>!t.inside_base&&dist(t)<=p.aggro_radius_m).sort((a,b)=>dist(a)-dist(b))[0];
    const dest=nearest||{x:g.base_x,y:g.base_y};const d=Math.hypot(dest.x-e.x,dest.y-e.y);
    const ratio=d?Math.min(p.step_meters,d)/d:0;
    const x=e.x+(dest.x-e.x)*ratio,y=e.y+(dest.y-e.y)*ratio;
    db.prepare('UPDATE entities SET x=?,y=?,next_tick=? WHERE game_id=? AND id=?').run(x,y,now+p.tick_interval_sec*1000,g.id,e.id);
    for(const t of candidates){
     const breach=t.inside_base&&t.role==='host'&&segmentDistance(e.x,e.y,x,y,g.base_x,g.base_y)<=p.kill_corridor_tolerance_m;
     const hit=!t.inside_base&&segmentDistance(e.x,e.y,x,y,t.x,t.y)<=p.kill_corridor_tolerance_m;
     if(!hit&&!breach){db.prepare('DELETE FROM warnings WHERE game_id=? AND entity=? AND player=?').run(g.id,e.id,t.id);continue}
     const w=db.prepare('SELECT since FROM warnings WHERE game_id=? AND entity=? AND player=?').get(g.id,e.id,t.id);
     if(!w){db.prepare('INSERT INTO warnings VALUES(?,?,?,?)').run(g.id,e.id,t.id,now);log(g.id,'ENTITY_WARNING',{entity:e.id,target:t.id});continue}
     if(now-w.since>=p.tick_interval_sec*1000){
      db.prepare('UPDATE players SET alive=0,inside_base=0 WHERE id=?').run(t.id);log(g.id,'ENTITY_ELIMINATION',{entity:e.id,target:t.id});
     }
    }
   }
   const ps=db.prepare('SELECT * FROM players WHERE game_id=? AND is_admin=0').all(g.id),h=ps.find(p=>p.role==='host');
   if(!h?.alive&&!ps.some(p=>p.alive&&p.inside_base&&p.role==='explorer')){db.prepare("UPDATE games SET phase='GAME_OVER_WIPE' WHERE id=?").run(g.id);log(g.id,'GAME_OVER_WIPE',{})}
   else if(h?.alive&&!ps.some(p=>p.alive&&p.role==='explorer')&&g.phase!=='LAST_MAN_STANDING'&&(ps.some(p=>p.role==='explorer')||g.phase!=='ACT1')){db.prepare("UPDATE games SET phase='LAST_MAN_STANDING',vote_deadline=? WHERE id=?").run(now+60000,g.id);log(g.id,'LAST_MAN_STANDING',{})}
  }
  db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
}
