import {scatterPoints} from './game.js';
import {notify} from './powerups.js';
import {signs,traits} from '../public/signs.js';

export const EVENT_MS=90000,BRIEFING_MS=300000,CLUE_AT=[30000,60000];

export const initFlow=db=>db.exec("CREATE TABLE IF NOT EXISTS flow(game_id TEXT PRIMARY KEY, stage TEXT NOT NULL, since INTEGER NOT NULL, paused INTEGER, clues TEXT NOT NULL DEFAULT '[]', given INTEGER NOT NULL DEFAULT 0)");
export const flowOf=(db,g)=>db.prepare("SELECT f.*,g.phase FROM flow f JOIN games g ON g.id=f.game_id WHERE f.game_id=? AND g.phase IN ('ACT1','ACT2','ACT3')").get(g);
export const isStage=(db,g,stage)=>flowOf(db,g)?.stage===stage;
const game=(db,g)=>db.prepare('SELECT * FROM games WHERE id=?').get(g);

function spreadProps(db,g){
 const s=game(db,g),radius=s.radius_m||100;
 db.prepare('DELETE FROM props WHERE game_id=?').run(g);
 scatterPoints(Math.max(1,s.prop_count),{radius,minR:Math.min(5,radius/4),minSep:4,cx:s.base_x,cy:s.base_y})
  .forEach((q,i)=>db.prepare('INSERT INTO props(game_id,id,x,y) VALUES(?,?,?,?)').run(g,'PROP-'+String(i+1).padStart(2,'0'),q.x,q.y));
}

export function startFlow(db,g,now){
 db.prepare("INSERT OR REPLACE INTO flow(game_id,stage,since) VALUES(?,'SEARCH',?)").run(g,now);
 spreadProps(db,g);
}

export function enterStage(db,g,stage,now){
 const f=db.prepare('SELECT * FROM flow WHERE game_id=?').get(g);
 if(!f)return;
 db.prepare('DELETE FROM warnings WHERE game_id=?').run(g);
 if(stage==='SEARCH'){
  if(f.paused)db.prepare('UPDATE games SET started_at=started_at+? WHERE id=?').run(now-f.paused,g);
  spreadProps(db,g);
  db.prepare('UPDATE entities SET next_tick=? WHERE game_id=?').run(now+10000,g);
  notify(db,g,'*','🔎 Nuovo atto: cercate i prop.',now);
 }
 if(stage==='EVENT'){
  db.prepare('UPDATE entities SET next_tick=?,next_tp=1 WHERE game_id=?').run(now,g);
  notify(db,g,'*','⚠ Il mostro si manifesta.',now);
 }
 if(stage==='BRIEFING')notify(db,g,'*','📻 Briefing: tornate alla base.',now);
 db.prepare('UPDATE flow SET stage=?,since=?,given=0,paused=? WHERE game_id=?').run(stage,now,stage==='SEARCH'?null:f.paused||now,g);
 db.prepare('UPDATE games SET version=version+1 WHERE id=?').run(g);
}

export function nextStage(db,g,now){
 const f=flowOf(db,g);
 if(!f)return;
 if(f.stage==='SEARCH')return enterStage(db,g,f.phase==='ACT3'?'BRIEFING':'EVENT',now);
 if(f.stage==='EVENT')return enterStage(db,g,'BRIEFING',now);
 if(f.phase==='ACT3')return db.prepare("UPDATE games SET phase='GAME_OVER_VOTE',version=version+1 WHERE id=?").run(g);
 db.prepare('UPDATE games SET phase=? WHERE id=?').run(f.phase==='ACT1'?'ACT2':'ACT3',g);
 enterStage(db,g,'SEARCH',now);
}

function giveClue(db,f,now){
 const entity=db.prepare('SELECT id FROM entities WHERE game_id=?').get(f.game_id)?.id;
 const clues=JSON.parse(f.clues),left=(traits[entity]||[]).filter(id=>!clues.includes(id));
 const central=db.prepare("SELECT id FROM players WHERE game_id=? AND role='centralinista' AND is_admin=0").get(f.game_id)?.id;
 const pick=left[Math.floor(Math.random()*left.length)],sign=signs.find(s=>s.id===pick);
 db.prepare('UPDATE flow SET given=given+1,clues=? WHERE game_id=?').run(JSON.stringify(sign?[...clues,sign.id]:clues),f.game_id);
 if(!sign||!central)return;
 notify(db,f.game_id,central,'🧩 Dato sul mostro: '+sign.label,now);
 if(!db.prepare('SELECT 1 FROM evidence WHERE game_id=? AND sign=?').get(f.game_id,sign.id))
  db.prepare("INSERT INTO evidence(id,game_id,author,title,description,category,pinned,x,y,created,kind,sign) VALUES(?,?,?,?,'','Indizio',1,?,?,?,'sign',?)")
   .run(crypto.randomUUID(),f.game_id,central,sign.label,40+clues.length*170,40,now,sign.id);
}

export function tickFlow(db,now=Date.now()){
 for(const {game_id:g} of db.prepare('SELECT game_id FROM flow').all()){
  const f=flowOf(db,g);
  if(!f)continue;
  if(f.stage==='SEARCH'){
   const p=db.prepare('SELECT COUNT(*) total,COUNT(collected_by) done FROM props WHERE game_id=?').get(g);
   if(p.total&&p.done===p.total)nextStage(db,g,now);
   continue;
  }
  if(f.stage==='EVENT'&&f.given<CLUE_AT.length&&now-f.since>=CLUE_AT[f.given])giveClue(db,f,now);
  if(now-f.since>=(f.stage==='EVENT'?EVENT_MS:BRIEFING_MS))nextStage(db,g,now);
 }
}

export function flowView(db,g,central,now=Date.now()){
 const f=flowOf(db,g);
 if(!f)return;
 const p=db.prepare('SELECT COUNT(*) total,COUNT(collected_by) done FROM props WHERE game_id=?').get(g);
 const left=f.stage==='SEARCH'?null:Math.max(0,Math.ceil((f.since+(f.stage==='EVENT'?EVENT_MS:BRIEFING_MS)-now)/1000));
 return {stage:f.stage,act:Number(f.phase.slice(3)),left,props:p,clues:central?JSON.parse(f.clues).map(id=>signs.find(s=>s.id===id).label):undefined};
}
