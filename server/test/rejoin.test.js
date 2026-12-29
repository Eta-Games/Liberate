import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,createRoom,joinRoom,authenticate,execute} from '../src/game.js';
import {initWorker,tick,RECONNECT_GRACE_MS} from '../src/worker.js';

test('same device rejoins a running game; a disconnected player is not eliminated',()=>{
 const db=openDB();initWorker(db);const room=createRoom(db),admin=authenticate(db,room.token);
 const devices=['a','b','c'].map(c=>c.repeat(32));
 const joined=['Ada','Berto','Cora'].map((n,i)=>joinRoom(db,room.invite,n,devices[i]));
 db.prepare('UPDATE players SET online_at=?').run(100000);
 execute(db,admin,'o','SET_ORIGIN',{lat:43.77,lon:11.25},100000);
 const {centralinista}=execute(db,admin,'s','START_ROUND',{},100000);
 execute(db,admin,'p','PICK_CENTRALINISTA',{target:centralinista},100000);
 const rows=()=>db.prepare('SELECT * FROM players WHERE device_hash IS NOT NULL ORDER BY rowid').all();
 const i=rows().findIndex(p=>p.role!=='centralinista'),c=rows().findIndex(p=>p.role==='centralinista'),id=rows()[i].id;
 const back=joinRoom(db,room.invite,'Altro',devices[i]);
 assert.equal(back.playerId,id);assert.equal(authenticate(db,back.token).id,id);
 assert.throws(()=>joinRoom(db,room.invite,'Dino','d'.repeat(32)),/iniziato/);
 assert.throws(()=>joinRoom(db,room.invite,'Ada',devices[c]),/dal PC/);
 const row=()=>db.prepare('SELECT * FROM players WHERE id=?').get(id);
 db.prepare('UPDATE players SET inside_base=0,offline_since=? WHERE id=?').run(101000,id);
 tick(db,102000);tick(db,140000);assert.equal(row().alive,1);
 db.prepare('UPDATE players SET offline_ms=? WHERE id=?').run(RECONNECT_GRACE_MS,id);
 tick(db,141000);tick(db,172000);assert.equal(row().alive,0);
 db.close();
});
