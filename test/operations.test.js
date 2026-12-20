import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,createRoom,joinRoom,authenticate,execute,snapshot} from '../src/game.js';
test('names, evidence approval and private radar',()=>{
 const db=openDB(),room=createRoom(db,'Operatore'),h=authenticate(db,room.token);
 const join=joinRoom(db,room.invite,'Ada'),p=authenticate(db,join.token);
 assert.match(room.invite,/^[A-Za-z0-9_-]{32}$/);
 assert.throws(()=>joinRoom(db,'123456789','Ada'));
 assert.throws(()=>joinRoom(db,room.invite,'Ada'));
 execute(db,p,'e1','ADD_EVIDENCE',{title:'Traccia',description:'Sul pavimento',category:'Traccia'});
 const hs=snapshot(db,h.game_id,h.id);assert.equal(hs.props.length,3);assert.equal(hs.evidence[0].pinned,0);
 assert.throws(()=>execute(db,p,'e2','PIN_EVIDENCE',{id:hs.evidence[0].id}));
 execute(db,h,'e3','PIN_EVIDENCE',{id:hs.evidence[0].id});
 execute(db,h,'e4','MOVE_EVIDENCE',{id:hs.evidence[0].id,x:400,y:300});
 assert.equal(snapshot(db,h.game_id,h.id).evidence[0].x,400);
 assert.equal(snapshot(db,p.game_id,p.id).props,undefined);db.close();
});
test('opt-in GPS conversion and stop',()=>{
 const db=openDB(),room=createRoom(db,'Operatore'),h=authenticate(db,room.token),p=authenticate(db,joinRoom(db,room.invite,'Ada').token);
 assert.throws(()=>execute(db,p,'g0','GPS',{lat:45,lon:9}));
 assert.throws(()=>execute(db,p,'g1','SET_ORIGIN',{lat:45,lon:9}));
 execute(db,h,'g2','SET_ORIGIN',{lat:45,lon:9});
 execute(db,p,'g3','GPS',{lat:45.0001,lon:9});
 const s=snapshot(db,h.game_id,h.id);assert.ok(s.players.find(x=>x.id===p.id).y>10);
 assert.equal(snapshot(db,p.game_id,p.id).game.origin_lat,undefined);
 assert.equal(db.prepare("SELECT payload FROM events WHERE key='g3'").get().payload,'{"shared":true}');
 execute(db,p,'g4','GPS_STOP');assert.equal(snapshot(db,h.game_id,h.id).players.find(x=>x.id===p.id).x,null);db.close();
});
