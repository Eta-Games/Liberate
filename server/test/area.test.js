import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,createRoom,joinRoom,authenticate,execute} from '../src/game.js';
import {initWorker,tick} from '../src/worker.js';

test('the circle cannot leave a player out, and staying outside eliminates after 30 s',()=>{
 const db=openDB();initWorker(db);const room=createRoom(db),admin=authenticate(db,room.token);
 const phones=['Ada','Berto','Cora'].map(n=>authenticate(db,joinRoom(db,room.invite,n).token));
 db.prepare('UPDATE players SET online_at=?,inside_base=0').run(100000);
 execute(db,admin,'o','SET_ORIGIN',{lat:43.77,lon:11.25},100000);
 const {centralinista}=execute(db,admin,'s','START_ROUND',{},100000);
 execute(db,admin,'p','PICK_CENTRALINISTA',{target:centralinista},100000);
 const t=phones.find(p=>p.id!==centralinista),row=()=>db.prepare('SELECT * FROM players WHERE id=?').get(t.id);
 const gps=(lat,at)=>execute(db,row(),'g'+at,'GPS',{lat,lon:11.25,accuracy:5},at);
 db.prepare('UPDATE players SET inside_base=0').run();
 gps(43.77,101000);
 const host=db.prepare('SELECT * FROM players WHERE id=?').get(centralinista);
 assert.throws(()=>execute(db,host,'m','SET_ORIGIN',{lat:43.78,lon:11.25,source:'manual'},102000),/fuori/);
 gps(43.775,103000);tick(db,104000);assert.equal(row().alive,1);
 gps(43.775,133000);tick(db,134500);assert.equal(row().alive,0);
 db.close();
});
