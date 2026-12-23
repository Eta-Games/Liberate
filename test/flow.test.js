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
 return {db,g,central,collect,run,impostor,phase};
}

test('tre atti: ricerca, briefing, decisione fino al voto scaduto',()=>{
 const {db,g,central,collect,run}=start();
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
 assert.equal(snapshot(db,g,central.id).flow.clues.length,4);
 assert.equal(run(now),'GAME_OVER_VOTE undefined');
});

test('allo scadere dell’atto si passa al briefing con meno eventi e il round non finisce',()=>{
 const {db,g,run}=start();
 tick(db,100000+31*60000);
 assert.equal(run(100000+600000),'ACT1 CHOOSE');
 assert.equal(run(100000+660000),'ACT1 BRIEFING');
 const f=db.prepare('SELECT * FROM stages').get();
 assert.equal(f.mode,'remote');
 assert.equal(f.events,0);
 assert.equal(f.until-f.since,180000);
});

test('il voto richiede anche l’Impostore',()=>{
 for(const right of [true,false]){
  const {db,central,collect,run,impostor,phase}=start();
  collect(101000);run(101000);
  execute(db,central,'b','BRIEFING',{mode:'remote'},101000);
  assert.throws(()=>execute(db,central,'x','VOTE',{entity:'thisMen'},102000),/Impostore/);
  execute(db,central,'v','VOTE',{entity:'thisMen',impostor:right?impostor:central.id},102000);
  assert.equal(phase(),right?'VICTORY_TEAM':'GAME_OVER_WRONG_IMPOSTOR');
 }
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
