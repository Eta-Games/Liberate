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
 return {db,g,central,collect,run};
}

test('tre atti con eventi e briefing fino al voto scaduto',()=>{
 const {db,g,central,collect,run}=start();
 let now=101000;
 for(const act of ['ACT1','ACT2']){
  assert.equal(run(now),act+' SEARCH');
  collect(now);
  assert.equal(run(now),act+' EVENT');
  run(now+30000);run(now+60000);
  assert.equal(run(now+90000),act+' BRIEFING');
  now+=90000+300000;
  run(now);
 }
 assert.equal(snapshot(db,g,central.id).flow.clues.length,4);
 collect(now);
 assert.equal(run(now),'ACT3 BRIEFING');
 assert.equal(run(now+300000),'GAME_OVER_VOTE undefined');
});

test('il round non scade durante il briefing e si può votare subito',()=>{
 const {db,g,central,collect,run}=start();
 assert.throws(()=>execute(db,central,'x','VOTE',{entity:'thisMen'},101000),/briefing/);
 collect(101000);run(101000);run(191000);
 db.prepare('UPDATE games SET round_minutes=1 WHERE id=?').run(g);
 tick(db,200000);
 assert.equal(run(200000),'ACT1 BRIEFING');
 execute(db,central,'v','VOTE',{entity:'thisMen'},200000);
 assert.equal(db.prepare('SELECT phase FROM games WHERE id=?').get(g).phase,'VICTORY_TEAM');
});

test('il Centralinista chiude il briefing e il nuovo atto ha prop nuovi',()=>{
 const {db,g,central,collect,run}=start();
 collect(101000);run(101000);run(191000);
 execute(db,central,'n','NEXT_STAGE',{},200000);
 assert.equal(run(200000),'ACT2 SEARCH');
 assert.equal(db.prepare('SELECT COUNT(collected_by) n FROM props WHERE game_id=?').get(g).n,0);
});
