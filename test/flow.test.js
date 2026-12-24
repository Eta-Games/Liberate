import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,createRoom,joinRoom,authenticate,execute,snapshot} from '../src/game.js';
import {initWorker,tick} from '../src/worker.js';
import {tickFlow} from '../src/flow.js';

function start(){
 const db=openDB();initWorker(db);const room=createRoom(db),admin=authenticate(db,room.token);
 for(const n of ['Ada','Berto','Cora'])joinRoom(db,room.invite,n);
 db.prepare('UPDATE players SET online_at=?').run(100000);
 execute(db,admin,'o','SET_ORIGIN',{lat:43.77,lon:11.25},100000);
 const {centralinista}=execute(db,admin,'s','START_ROUND',{},100000);
 execute(db,admin,'p','PICK_CENTRALINISTA',{target:centralinista},100000);
 const g=admin.game_id,central=db.prepare('SELECT * FROM players WHERE id=?').get(centralinista);
 const explorer=db.prepare("SELECT * FROM players WHERE game_id=? AND role='explorer' AND is_admin=0").get(g);
 let n=0;
 const collect=now=>{for(const q of db.prepare('SELECT * FROM props WHERE game_id=?').all(g)){
  db.prepare('UPDATE players SET x=?,y=?,gps_at=? WHERE id=?').run(q.x,q.y,now,explorer.id);
  execute(db,explorer,'c'+n++,'COLLECT_PROP',{id:q.id},now);
 }};
 const run=now=>{tickFlow(db,now);const s=snapshot(db,g,central.id);return s.game.phase+' '+s.flow?.stage};
 const impostor=db.prepare("SELECT id FROM players WHERE game_id=? AND role='impostor'").get(g).id;
 const phase=()=>db.prepare('SELECT phase FROM games WHERE id=?').get(g).phase;
 const entity=db.prepare('SELECT id FROM entities WHERE game_id=?').get(g).id;
 return {db,g,central,collect,run,impostor,phase,entity};
}

test('tre atti: ricerca, briefing, decisione fino al voto scaduto',()=>{
 const {db,g,central,collect,run,entity}=start();
 let now=101000;
 for(const act of ['ACT1','ACT2','ACT3']){
  collect(now);
  assert.equal(run(now),act+' CHOOSE');
  execute(db,central,'b'+act,'BRIEFING',{mode:'base'},now);
  for(let i=1;i<=3;i++)run(now+i*90000);
  now+=300000;
  assert.equal(run(now),act+' DECIDE');
  now+=60000;
  if(act!=='ACT3')run(now);
 }
 assert.equal(snapshot(db,g,central.id).flow.clues.length,entity==='gnomo'?3:4);
 assert.equal(run(now),'GAME_OVER_VOTE undefined');
});

function timeout(collected){
 const t=start(),{db,g,run}=t;
 db.prepare('UPDATE games SET prop_count=3 WHERE id=?').run(g);
 db.prepare('DELETE FROM props WHERE game_id=? AND id>?').run(g,'PROP-03');
 db.prepare('UPDATE props SET collected_by=? WHERE game_id=? AND id<=?').run('x',g,'PROP-0'+collected);
 run(700000);
 return {...t,alive:db.prepare("SELECT COUNT(*) n FROM players WHERE game_id=? AND role='explorer' AND alive=1 AND is_admin=0").get(g).n};
}

test('tempo scaduto: spavento, uccisione o tutti presi secondo i prop',()=>{
 assert.equal(timeout(2).alive,1);
 assert.equal(timeout(1).alive,0);
 assert.equal(timeout(0).phase(),'GAME_OVER_ENTITY');
});

const everyone=(db,g)=>db.prepare('SELECT * FROM players WHERE game_id=? AND alive=1 AND is_admin=0').all(g);
// Tutti votano `target`; il bersaglio vota qualcun altro.
function voteOut(db,g,target,now){
 for(const p of everyone(db,g))execute(db,p,'bv-'+p.id+now,'BALLOT',{target:p.id===target?everyone(db,g).find(q=>q.id!==target).id:target},now);
}
function briefing(){
 const t=start();t.collect(101000);t.run(101000);
 execute(t.db,t.central,'b','BRIEFING',{mode:'remote'},101000);
 execute(t.db,t.central,'sb','START_BALLOT',{},101000);
 return t;
}

test('voto impostore: esce il più votato, una volta per atto',()=>{
 const {db,g,central,impostor,phase,entity}=briefing();
 assert.throws(()=>execute(db,central,'n','NEXT_STAGE',{},101000),/voto/);
 voteOut(db,g,impostor,102000);
 assert.equal(phase(),'ACT1');
 assert.equal(db.prepare('SELECT alive FROM players WHERE id=?').get(impostor).alive,0);
 assert.throws(()=>execute(db,central,'again','START_BALLOT',{},102000));
 execute(db,central,'e','VOTE',{entity},103000);
 assert.equal(phase(),'VICTORY_TEAM');
});

test('voto impostore: allo scadere senza voti non esce nessuno',()=>{
 const {db,g,run}=briefing(),before=everyone(db,g).length;
 run(161000);
 assert.equal(everyone(db,g).length,before);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM ballots').get().n,0);
});

test('cacciare il Centralinista innocente fa perdere',()=>{
 const {db,g,central,phase}=briefing();
 voteOut(db,g,central.id,102000);
 assert.equal(phase(),'GAME_OVER_CENTRALINISTA');
});

test('cacciare il Centralinista Impostore: se ne sorteggia un altro',()=>{
 const {db,g,central,impostor,phase}=briefing();
 db.prepare('UPDATE players SET impostor=0,role=\'explorer\' WHERE id=?').run(impostor);
 db.prepare('UPDATE players SET impostor=1 WHERE id=?').run(central.id);
 voteOut(db,g,central.id,102000);
 assert.equal(phase(),'ACT1');
 const next=db.prepare("SELECT id,alive FROM players WHERE game_id=? AND role='centralinista'").get(g);
 assert.ok(next.alive&&next.id!==central.id);
});

test('entità giusta: a metà se l’Impostore è ancora in gioco',()=>{
 const {db,central,collect,run,phase,entity}=start();
 collect(101000);run(101000);
 execute(db,central,'b','BRIEFING',{mode:'remote'},101000);
 execute(db,central,'v','VOTE',{entity},102000);
 assert.equal(phase(),'GAME_OVER_PARTIAL');
});

test('tempi modificabili e nuovo atto con prop nuovi',()=>{
 const {db,g,central,collect,run}=start();
 execute(db,central,'s','FLOW_SETTINGS',{base:8},101000);
 assert.throws(()=>execute(db,central,'z','FLOW_SETTINGS',{act:0},101000),/Valore/);
 collect(101000);run(101000);
 execute(db,central,'b','BRIEFING',{mode:'base'},101000);
 const f=db.prepare('SELECT * FROM stages').get();
 assert.equal(f.until-f.since,480000);
 execute(db,central,'n1','NEXT_STAGE',{},102000);
 execute(db,central,'n2','NEXT_STAGE',{},103000);
 assert.equal(run(103000),'ACT2 SEARCH');
 assert.equal(db.prepare('SELECT COUNT(collected_by) n FROM props WHERE game_id=?').get(g).n,0);
});

test('Ciochins si può avviare ed è l’unica entità della partita',()=>{
 const db=openDB();initWorker(db);const room=createRoom(db),admin=authenticate(db,room.token);
 for(const n of ['Ada','Berto','Cora'])joinRoom(db,room.invite,n);
 db.prepare('UPDATE players SET online_at=?').run(100000);
 execute(db,admin,'o','SET_ORIGIN',{lat:43.77,lon:11.25},100000);
 execute(db,admin,'f','FORCE_START',{entity:'ciochins'},100000);
 assert.deepEqual(db.prepare('SELECT id FROM entities WHERE game_id=?').all(admin.game_id).map(e=>e.id),['ciochins']);
 for(let t=101000;t<200000;t+=3000)tick(db,t);
 assert.match(String(Buffer.from(db.prepare("SELECT data FROM photos WHERE kind='leak'").get().data)),/url\(#speed\)/);
});

test('Pacciani continua a inseguire chi ha puntato, fino alla base o dopo tre minuti',async()=>{
 const {stalked,initStalk}=await import('../src/pacciani.js');
 const {db,g}=start();initStalk(db);
 const p=db.prepare("SELECT * FROM players WHERE game_id=? AND role='explorer' AND is_admin=0").get(g);
 db.prepare('UPDATE players SET inside_base=0 WHERE id=?').run(p.id);
 assert.equal(stalked(db,g,[p],()=>10,20,0)?.id,p.id);
 assert.equal(stalked(db,g,[p],()=>500,20,170000)?.id,p.id);
 assert.equal(stalked(db,g,[p],()=>500,20,190000),undefined);
 stalked(db,g,[p],()=>10,20,200000);
 db.prepare('UPDATE players SET inside_base=1 WHERE id=?').run(p.id);
 assert.equal(stalked(db,g,[],()=>500,20,201000),undefined);
});
