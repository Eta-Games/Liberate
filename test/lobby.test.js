import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,createRoom,joinRoom,authenticate,execute,snapshot} from '../src/game.js';
const A={lat:43.7696,lon:11.2558},FAR={lat:43.7796,lon:11.2558};
function setup(){
 const db=openDB(),room=createRoom(db),pc=authenticate(db,room.token);
 const phones=['Ada','Berto','Cora'].map(n=>authenticate(db,joinRoom(db,room.invite,n).token));
 return {db,pc,phones};
}
let k=0;
const gps=(db,p,pos,accuracy=5)=>execute(db,p,'g'+k++,'GPS',{...pos,accuracy},1000);
const game=(db,pc)=>snapshot(db,pc.game_id,pc.id).game;

test('the first reliable phone sets the base and the far one is kicked',()=>{
 const {db,pc,phones:[a,b,c]}=setup();
 gps(db,c,FAR,80);assert.equal(game(db,pc).origin_set,false);
 gps(db,a,FAR);assert.ok(Math.abs(game(db,pc).origin_lat-FAR.lat)<1e-6);
 gps(db,b,A);
 assert.deepEqual(gps(db,c,A).kicked,[a.id]);
 assert.ok(Math.abs(game(db,pc).origin_lat-A.lat)<1e-6);
 db.close();
});

test('the PC position is used only when reliable and phones override it',()=>{
 const {db,pc,phones:[a]}=setup();
 assert.throws(()=>execute(db,pc,'bad','SET_ORIGIN',{...FAR,accuracy:500}),/attendibile/);
 execute(db,pc,'ok','SET_ORIGIN',{...FAR,accuracy:10});
 gps(db,a,A);assert.ok(Math.abs(game(db,pc).origin_lat-A.lat)<1e-6);
 db.close();
});

test('the PC confirms the Centralinista, logs in as that player and follows a handoff',()=>{
 const db=openDB(),room=createRoom(db),pc=authenticate(db,room.token);
 const tokens=['Ada','Berto','Cora'].map(n=>joinRoom(db,room.invite,n).token);
 const phones=tokens.map(t=>authenticate(db,t));
 db.prepare('UPDATE players SET online_at=?').run(1000);
 for(const p of phones)gps(db,p,A);
 execute(db,pc,'start','START_ROUND',{},1000);
 execute(db,pc,'pick','PICK_CENTRALINISTA',{target:phones[1].id},1001);
 assert.equal(authenticate(db,room.token).id,phones[1].id);
 assert.equal(authenticate(db,tokens[1]).is_admin,1);
 assert.throws(()=>execute(db,authenticate(db,tokens[1]),'adv','ADVANCE',{},1002),/impostazioni/);
 db.prepare("UPDATE players SET role='explorer' WHERE id=?").run(phones[2].id);
 execute(db,authenticate(db,room.token),'hand','HANDOFF',{target:phones[2].id},1003);
 assert.equal(authenticate(db,room.token).id,phones[2].id);
 assert.equal(authenticate(db,tokens[1]).id,phones[1].id);
 assert.equal(authenticate(db,tokens[2]).is_admin,1);
 db.close();
});
