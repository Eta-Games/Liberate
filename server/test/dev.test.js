import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,createRoom,joinRoom,authenticate,execute} from '../src/game.js';
import {initWorker,tick} from '../src/worker.js';
for(const n of [1,2])test('avvio forzato con '+n+' telefoni',()=>{
 const db=openDB();initWorker(db);const room=createRoom(db),h=authenticate(db,room.token);
 for(const name of ['Ada','Bea'].slice(0,n))joinRoom(db,room.invite,name);
 db.prepare('UPDATE players SET online_at=?').run(100000);
 execute(db,h,'o','SET_ORIGIN',{lat:43.77,lon:11.25},100000);
 execute(db,h,'f','FORCE_START',{entity:'thisMen'},100000);
 for(let t=101000;t<200000;t+=5000)tick(db,t);
 assert.equal(db.prepare('SELECT phase FROM games').get().phase,'ACT1');
 assert.equal(db.prepare('SELECT id FROM entities').get().id,'thisMen');
});
