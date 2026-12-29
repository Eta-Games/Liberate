import {randomInt} from 'node:crypto';
import {scatterPoints} from './game.js';
import {movePc} from './roles.js';
import {lookOf} from './entities.js';
import {initStalk,dropStalk} from './pacciani.js';
import {notify,shield,setFx,active} from './powerups.js';
import {signs,traits} from '../public/signs.js';

const LIMITS={act:[10,1,120],base:[5,1,60],remote:[3,1,60],events:[3,0,10],decide:[60,10,600]};
const COLUMNS=Object.keys(LIMITS);

export function initFlow(db){
 initStalk(db);
 db.exec(`CREATE TABLE IF NOT EXISTS flow_settings(game_id TEXT PRIMARY KEY, ${COLUMNS.map(c=>c+' INTEGER NOT NULL DEFAULT '+LIMITS[c][0]).join(', ')});
 CREATE TABLE IF NOT EXISTS stages(game_id TEXT PRIMARY KEY, stage TEXT NOT NULL, since INTEGER NOT NULL, until INTEGER NOT NULL, mode TEXT, events INTEGER NOT NULL DEFAULT 0, given INTEGER NOT NULL DEFAULT 0, clues TEXT NOT NULL DEFAULT '[]');
 CREATE TABLE IF NOT EXISTS ballots(game_id TEXT PRIMARY KEY, since INTEGER NOT NULL, until INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS ballot_votes(game_id TEXT NOT NULL, voter TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY(game_id,voter))`);
}
export function settingsOf(db,g){
 db.prepare('INSERT OR IGNORE INTO flow_settings(game_id) VALUES(?)').run(g);
 return db.prepare('SELECT * FROM flow_settings WHERE game_id=?').get(g);
}
export function saveSettings(db,g,values){
 const old=settingsOf(db,g);
 const next=COLUMNS.map(c=>{
  const n=Number(values[c]??old[c]),[,min,max]=LIMITS[c];
  if(!Number.isInteger(n)||n<min||n>max)throw Error('Valore non valido ('+min+'-'+max+').');
  return n;
 });
 db.prepare(`UPDATE flow_settings SET ${COLUMNS.map(c=>c+'=?').join()} WHERE game_id=?`).run(...next,g);
}

export const flowOf=(db,g)=>db.prepare("SELECT s.*,g.phase FROM stages s JOIN games g ON g.id=s.game_id WHERE s.game_id=? AND g.phase IN ('ACT1','ACT2','ACT3')").get(g);
export const isStage=(db,g,...names)=>names.includes(flowOf(db,g)?.stage);
export const isPaused=(db,g)=>isStage(db,g,'CHOOSE','BRIEFING','DECIDE');
export const isGroup=(db,g)=>{const f=flowOf(db,g);return f?.stage==='BRIEFING'&&f.mode==='remote'};

const propsOf=(db,g)=>db.prepare('SELECT COUNT(*) total,COUNT(collected_by) done FROM props WHERE game_id=?').get(g);

function spreadProps(db,g){
 const s=db.prepare('SELECT * FROM games WHERE id=?').get(g),radius=s.radius_m||100;
 db.prepare('DELETE FROM props WHERE game_id=?').run(g);
 scatterPoints(Math.max(1,s.prop_count),{radius,minR:Math.min(5,radius/4),minSep:4,cx:s.base_x,cy:s.base_y})
  .forEach((q,i)=>db.prepare('INSERT INTO props(game_id,id,x,y) VALUES(?,?,?,?)').run(g,'PROP-'+String(i+1).padStart(2,'0'),q.x,q.y));
}

function setStage(db,g,stage,now,ms,mode=null,events=0){
 db.prepare('UPDATE stages SET stage=?,since=?,until=?,mode=?,events=?,given=0 WHERE game_id=?').run(stage,now,now+ms,mode,events,g);
 db.prepare('DELETE FROM warnings WHERE game_id=?').run(g);
 db.prepare('UPDATE games SET version=version+1 WHERE id=?').run(g);
}

export function startSearch(db,g,now){
 if(!db.prepare('SELECT 1 FROM stages WHERE game_id=?').get(g))return;
 spreadProps(db,g);
 dropStalk(db,g);
 db.prepare('UPDATE entities SET next_tick=? WHERE game_id=?').run(now+10000,g);
 setStage(db,g,'SEARCH',now,settingsOf(db,g).act*60000);
 notify(db,g,'*','🔎 Cercate i prop.',now);
}

export function startFlow(db,g,now){
 clearBallot(db,g);
 db.prepare("INSERT OR REPLACE INTO stages(game_id,stage,since,until) VALUES(?,'SEARCH',?,?)").run(g,now,now);
 startSearch(db,g,now);
}

const BALLOT_MS=60000;
export const ballotOf=(db,g)=>db.prepare('SELECT * FROM ballots WHERE game_id=?').get(g);
const voters=(db,g)=>db.prepare('SELECT id,name,role FROM players WHERE game_id=? AND alive=1 AND is_admin=0').all(g);
const votesOf=(db,g)=>db.prepare('SELECT v.voter,v.target FROM ballot_votes v JOIN players p ON p.id=v.voter AND p.alive=1 WHERE v.game_id=?').all(g);
function clearBallot(db,g){
 db.prepare('DELETE FROM ballots WHERE game_id=?').run(g);
 db.prepare('DELETE FROM ballot_votes WHERE game_id=?').run(g);
}

export function startBallot(db,g,now){
 const f=flowOf(db,g);
 if(!f||!['BRIEFING','DECIDE'].includes(f.stage))throw Error('Il voto impostore si avvia durante un briefing.');
 if(ballotOf(db,g))throw Error('C’è già un voto in corso.');
 if(active(db,g,'*','CAUGHT',now))throw Error('L’Impostore è già stato cacciato.');
 if(active(db,g,'*','ACCUSE_'+f.phase,now))throw Error('Avete già votato l’Impostore in questo atto.');
 setFx(db,g,'*','ACCUSE_'+f.phase,Number.MAX_SAFE_INTEGER);
 db.prepare('INSERT INTO ballots VALUES(?,?,?)').run(g,now,now+BALLOT_MS);
 notify(db,g,'*','🗳 Il Centralinista ha avviato il voto impostore.',now);
}

export function ballotVote(db,g,voter,target,now){
 if(!ballotOf(db,g)||!flowOf(db,g))throw Error('Nessun voto in corso.');
 const people=voters(db,g);
 if(!people.some(p=>p.id===voter))throw Error('Non puoi votare.');
 if(target===voter||!people.some(p=>p.id===target))throw Error('Sospettato non valido.');
 db.prepare('INSERT OR REPLACE INTO ballot_votes VALUES(?,?,?)').run(g,voter,target);
 const cast=new Set(votesOf(db,g).map(v=>v.voter));
 return people.every(p=>cast.has(p.id))?closeBallot(db,g,now):[];
}

// Chiude il voto e restituisce le sessioni da ricollegare (cambio di Centralinista).
function closeBallot(db,g,now){
 const ballot=ballotOf(db,g),count={};
 for(const v of votesOf(db,g))count[v.target]=(count[v.target]||0)+1;
 clearBallot(db,g);
 // Il tempo dello stage resta fermo mentre si vota.
 db.prepare('UPDATE stages SET since=since+?,until=until+? WHERE game_id=?').run(now-ballot.since,now-ballot.since,g);
 db.prepare('UPDATE games SET version=version+1 WHERE id=?').run(g);
 const people=voters(db,g),max=Math.max(0,...people.map(p=>count[p.id]||0)),top=people.filter(p=>max&&count[p.id]===max);
 if(top.length!==1){notify(db,g,'*',max?'🗳 Parità: non esce nessuno.':'🗳 Nessun voto: non esce nessuno.',now);return []}
 const out=top[0],impostor=!!db.prepare('SELECT impostor FROM players WHERE id=?').get(out.id).impostor,central=out.role==='centralinista';
 if(impostor)setFx(db,g,'*','CAUGHT',Number.MAX_SAFE_INTEGER);
 db.prepare('UPDATE players SET alive=0,inside_base=0,pending=0 WHERE id=?').run(out.id);
 notify(db,g,'*',(out.name||'Il giocatore')+(impostor?' era l’Impostore. L’entità è ancora qui.':' non era l’Impostore.'),now);
 if(!central)return [];
 const others=people.filter(p=>p.id!==out.id);
 // Cacciare un Centralinista innocente fa perdere; se era l'Impostore se ne sorteggia un altro.
 if(!impostor||!others.length){db.prepare("UPDATE games SET phase='GAME_OVER_CENTRALINISTA' WHERE id=?").run(g);return []}
 const next=others[randomInt(others.length)];
 db.prepare("UPDATE players SET role='impostor' WHERE id=?").run(out.id);
 db.prepare("UPDATE players SET role='centralinista',inside_base=1,pending=0 WHERE id=?").run(next.id);
 notify(db,g,'*','📞 Nuovo Centralinista sorteggiato: '+(next.name||'un giocatore')+'.',now);
 return movePc(db,g,out.id,next.id);
}

export function startBriefing(db,g,mode,now){
 if(!isStage(db,g,'CHOOSE'))throw Error('Non si può avviare un briefing adesso.');
 if(!['base','remote'].includes(mode))throw Error('Tipo di briefing non valido.');
 const s=settingsOf(db,g);
 setStage(db,g,'BRIEFING',now,s[mode]*60000,mode,s.events);
 notify(db,g,'*',mode==='base'?'📻 Briefing in sede: tornate alla base.':'📻 Briefing a distanza: entrate nella chiamata.',now);
}

function monsterHunt(db,g,now){
 const p=propsOf(db,g);
 if(p.done>=p.total)return false;
 const e=db.prepare('SELECT x,y FROM entities WHERE game_id=?').get(g);
 const prey=db.prepare("SELECT id,name,x,y,inside_base FROM players WHERE game_id=? AND role='explorer' AND alive=1 AND is_admin=0").all(g);
 if(!e||!prey.length)return false;
 const far=q=>q.x==null?Infinity:Math.hypot(q.x-e.x,q.y-e.y);
 prey.sort((a,b)=>a.inside_base-b.inside_base||far(a)-far(b));
 const nearest=prey[0],all=p.done===0,kill=p.done<p.total/2;
 if(nearest.x!=null)db.prepare('UPDATE entities SET x=?,y=? WHERE game_id=?').run(nearest.x+4,nearest.y+4,g);
 setFx(db,g,all?'*':nearest.id,'SCARE',now+7000);
 if(!kill){
  notify(db,g,'*','👁 Il mostro è addosso a '+nearest.name+'… e si ferma.',now);
  return false;
 }
 if(db.prepare('SELECT dev_safe FROM games WHERE id=?').get(g).dev_safe)return false;
 for(const q of all?prey:[nearest]){
  if(shield(db,g,q.id,now))continue;
  db.prepare('UPDATE players SET alive=0,inside_base=0 WHERE id=?').run(q.id);
  notify(db,g,'*','💀 Il mostro ha preso '+q.name+'.',now);
 }
 if(!all||db.prepare("SELECT 1 FROM players WHERE game_id=? AND role='explorer' AND alive=1 AND is_admin=0").get(g))return false;
 db.prepare("UPDATE games SET phase='GAME_OVER_ENTITY',version=version+1 WHERE id=?").run(g);
 return true;
}

export function castVote(db,g,payload,now){
 const staged=!!db.prepare('SELECT 1 FROM stages WHERE game_id=?').get(g);
 const impostor=db.prepare("SELECT alive FROM players WHERE game_id=? AND impostor=1 AND is_admin=0").get(g);
 const entity=String(payload.entity||'');
 const end=result=>{db.prepare('UPDATE games SET phase=? WHERE id=?').run(result,g);return {result}};
 const actual=db.prepare('SELECT id FROM entities WHERE game_id=? LIMIT 1').get(g)?.id;
 if(!actual||!traits[entity])throw Error('Scegli un’entità valida.');
 if(entity!==actual)return end('GAME_OVER_WRONG_ENTITY');
 return end(staged&&impostor?.alive?'GAME_OVER_PARTIAL':'VICTORY_TEAM');
}

export function nextStage(db,g,now){
 const f=flowOf(db,g);
 if(!f)return;
 const s=settingsOf(db,g);
 if(f.stage==='SEARCH'){
  if(monsterHunt(db,g,now))return;
  setStage(db,g,'CHOOSE',now,s.decide*1000);return notify(db,g,'*','⏸ Ricerca finita: arriva il briefing.',now)}
 if(f.stage==='CHOOSE')return startBriefing(db,g,'remote',now);
 if(f.stage==='BRIEFING'){setStage(db,g,'DECIDE',now,s.decide*1000);return notify(db,g,'*','⚖ Briefing chiuso: il Centralinista decide.',now)}
 if(f.phase==='ACT3')return db.prepare("UPDATE games SET phase='GAME_OVER_VOTE',version=version+1 WHERE id=?").run(g);
 db.prepare('UPDATE games SET phase=? WHERE id=?').run(f.phase==='ACT1'?'ACT2':'ACT3',g);
 startSearch(db,g,now);
}

export function addTime(db,g,ms){
 if(!isStage(db,g,'SEARCH'))return false;
 db.prepare('UPDATE stages SET until=until+? WHERE game_id=?').run(ms,g);
 return true;
}

const eventAt=(f,i)=>f.since+(f.until-f.since)*((i+.5)/f.events)**2*.9;

function monsterEvent(db,f,now){
 const g=f.game_id,entity=db.prepare('SELECT id FROM entities WHERE game_id=?').get(g)?.id;
 const clues=JSON.parse(f.clues),left=(traits[entity]||[]).filter(id=>!clues.includes(id));
 const pick=left[Math.floor(Math.random()*left.length)],sign=signs.find(s=>s.id===pick);
 const central=db.prepare("SELECT id FROM players WHERE game_id=? AND role='centralinista' AND is_admin=0").get(g)?.id;
 db.prepare('UPDATE stages SET given=given+1,clues=? WHERE game_id=?').run(JSON.stringify(sign?[...clues,sign.id]:clues),g);
 notify(db,g,'*','👁 Il mostro si manifesta.',now);
 if(!sign||!central)return;
 notify(db,g,central,'🧩 Dato sul mostro: '+sign.label,now);
 if(!db.prepare('SELECT 1 FROM evidence WHERE game_id=? AND sign=?').get(g,sign.id))
  db.prepare("INSERT INTO evidence(id,game_id,author,title,description,category,pinned,x,y,created,kind,sign) VALUES(?,?,?,?,'','Indizio',1,?,?,?,'sign',?)")
   .run(crypto.randomUUID(),g,central,sign.label,40+clues.length*170,40,now,sign.id);
}

export function tickFlow(db,now=Date.now()){
 const relogins=[];
 for(const {game_id:g} of db.prepare('SELECT game_id FROM stages').all()){
  const f=flowOf(db,g);
  if(!f)continue;
  const ballot=ballotOf(db,g);
  if(ballot){
   if(now>=ballot.until){
    db.exec('BEGIN');
    try{const ids=closeBallot(db,g,now);db.exec('COMMIT');if(ids.length)relogins.push([g,ids])}catch(e){db.exec('ROLLBACK');throw e}
   }
   continue;
  }
  if(f.stage==='BRIEFING'&&f.given<f.events&&now>=eventAt(f,f.given))monsterEvent(db,f,now);
  const p=propsOf(db,g);
  if(now>=f.until||(f.stage==='SEARCH'&&p.total&&p.done===p.total))nextStage(db,g,now);
 }
 return relogins;
}

function ballotView(db,g,actor,now){
 const b=ballotOf(db,g);
 if(!b)return;
 const people=voters(db,g),votes=votesOf(db,g);
 return {left:Math.max(0,Math.ceil((b.until-now)/1000)),voted:votes.length,total:people.length,mine:votes.find(v=>v.voter===actor)?.target,
  people:people.filter(p=>p.id!==actor).map(p=>({id:p.id,name:(p.name||p.id.split('-').at(-1))+(p.role==='centralinista'?' (Centralinista)':'')}))};
}
export function flowView(db,g,central,actor,now=Date.now()){
 const f=flowOf(db,g);
 if(!f)return;
 return {ballot:ballotView(db,g,actor,now),accused:active(db,g,'*','ACCUSE_'+f.phase,now),stage:f.stage,mode:f.mode,act:Number(f.phase.slice(3)),left:Math.max(0,Math.ceil((f.until-now)/1000)),props:propsOf(db,g),look:lookOf(db,g),given:f.given,caught:active(db,g,'*','CAUGHT',now),scare:db.prepare("SELECT player target,until id FROM powerfx WHERE game_id=? AND kind='SCARE' AND until>?").get(g,now),clues:central?JSON.parse(f.clues).map(id=>signs.find(s=>s.id===id).label):undefined};
}
