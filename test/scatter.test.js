import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,createRoom,joinRoom,authenticate,execute,snapshot,scatterPoints} from '../src/game.js';

function setup(){
 const db=openDB(),room=createRoom(db,'Operatore'),h=authenticate(db,room.token);
 const p=authenticate(db,joinRoom(db,room.invite,'Ada').token);
 return {db,h,p};
}
const dist=q=>Math.hypot(q.x,q.y);

test('scatterPoints stays inside the ring and respects separation',()=>{
 const pts=scatterPoints(40,{radius:200,minR:50,minSep:10});
 assert.equal(pts.length,40);
 for(const q of pts){assert.ok(dist(q)<=200.1&&dist(q)>=49.9)}
});

test('SCATTER needs host, origin and a valid radius',()=>{
 const {db,h,p}=setup();
 assert.throws(()=>execute(db,h,'s0','SCATTER',{radius:100}),/riferimento GPS/);
 execute(db,h,'o','SET_ORIGIN',{lat:43.77,lon:11.25});
 assert.throws(()=>execute(db,p,'s1','SCATTER',{radius:100}),/Centralinista o host PC richiesto/);
 for(const radius of [0,10,6000,NaN,'x'])assert.throws(()=>execute(db,h,'bad'+radius,'SCATTER',{radius}),/Raggio/);
 assert.throws(()=>execute(db,h,'s2','SCATTER',{radius:100,tokens:500}));
 db.close();
});

test('SCATTER spreads tokens, props and monsters within the radius',()=>{
 const {db,h}=setup();
 execute(db,h,'o','SET_ORIGIN',{lat:43.77,lon:11.25});
 const r=execute(db,h,'s','SCATTER',{radius:150,tokens:20,props:8});
 assert.deepEqual(r.scatter,{radius:150,tokens:20,props:8,entities:6});
 const s=snapshot(db,h.game_id,h.id);
 assert.equal(s.game.radius_m,150);assert.equal(s.tokens.length,20);assert.equal(s.props.length,8);
 for(const q of [...s.tokens,...s.props,...s.entities])assert.ok(dist(q)<=150.1);
 for(const e of s.entities)assert.ok(dist(e)>=59.9);
 // idempotent retry does not scatter twice
 assert.deepEqual(execute(db,h,'s','SCATTER',{radius:150,tokens:20,props:8}),r);
 // a second scatter replaces everything
 execute(db,h,'s3','SCATTER',{radius:80,tokens:5,props:0});
 const s2=snapshot(db,h.game_id,h.id);
 assert.equal(s2.tokens.length,5);assert.equal(s2.props.length,0);
 db.close();
});

test('props stay empty after reopening a scattered game',()=>{
 const db=openDB(),room=createRoom(db,'Operatore'),h=authenticate(db,room.token);
 execute(db,h,'o','SET_ORIGIN',{lat:43.77,lon:11.25});
 execute(db,h,'s','SCATTER',{radius:100,tokens:3,props:0});
 assert.equal(db.prepare('SELECT COUNT(*) n FROM props').get().n,0);
 db.close();
});

test('players collect tokens by walking over them; players see only nearby ones',()=>{
 const {db,h,p}=setup();
 execute(db,h,'o','SET_ORIGIN',{lat:43.77,lon:11.25});
 execute(db,h,'s','SCATTER',{radius:100,tokens:10,props:0});
 const t=snapshot(db,h.game_id,h.id).tokens[0];
 assert.equal(snapshot(db,p.game_id,p.id).tokens,undefined);
 // far away: nothing collected
 execute(db,p,'g1','GPS',{x:t.x+30,y:t.y});
 let ps=snapshot(db,p.game_id,p.id);
 assert.equal(ps.token_progress.collected,0);assert.ok(ps.tokens_nearby.some(n=>n.id===t.id));
 // poor accuracy: no pick-up
 assert.equal(execute(db,p,'g2','GPS',{x:t.x,y:t.y,accuracy:80}).collected,undefined);
 // close with good accuracy: collected
 const r=execute(db,p,'g3','GPS',{x:t.x+2,y:t.y,accuracy:5});
 assert.deepEqual(r.collected,[t.id]);
 ps=snapshot(db,p.game_id,p.id);assert.equal(ps.token_progress.collected,1);assert.ok(!ps.tokens_nearby.some(n=>n.id===t.id));
 assert.equal(snapshot(db,h.game_id,h.id).tokens.find(x=>x.id===t.id).collected_by,p.id);
 // the host never collects
 execute(db,h,'g4','GPS',{x:snapshot(db,h.game_id,h.id).tokens[1].x,y:snapshot(db,h.game_id,h.id).tokens[1].y});
 assert.equal(snapshot(db,h.game_id,h.id).token_progress.collected,1);
 db.close();
});

import {toLocal,toLatLon,lonToTileX,latToTileY,tileXToLon,tileYToLat} from '../public/satmap.js';
test('satellite projection matches the server local frame and tile grid',()=>{
 const o={lat:43.7696,lon:11.2558,base_x:0,base_y:0};
 const p=toLocal(o,o.lat+0.001,o.lon+0.001),back=toLatLon(o,p.x,p.y);
 assert.ok(Math.abs(back.lat-(o.lat+0.001))<1e-9&&Math.abs(back.lon-(o.lon+0.001))<1e-9);
 assert.ok(p.y>100&&p.y<120&&p.x>75&&p.x<85);
 for(const z of [10,15,19]){
  const x=lonToTileX(o.lon,z),y=latToTileY(o.lat,z);
  assert.ok(Math.abs(tileXToLon(x,z)-o.lon)<1e-9&&Math.abs(tileYToLat(y,z)-o.lat)<1e-9);
 }
 // a tile is ~ 40075 km * cos(lat) / 2^z wide: sanity check at z=15 (~ 700 m at Florence)
 const w=toLocal(o,o.lat,tileXToLon(Math.floor(lonToTileX(o.lon,15))+1,15)).x-toLocal(o,o.lat,tileXToLon(Math.floor(lonToTileX(o.lon,15)),15)).x;
 assert.ok(w>800&&w<900);
});

test('players get the zone (for the map) but not monsters, props or all tokens',()=>{
 const {db,h,p}=setup();
 assert.equal(snapshot(db,p.game_id,p.id).game.zone,undefined);
 execute(db,h,'o','SET_ORIGIN',{lat:43.77,lon:11.25});
 assert.deepEqual(snapshot(db,p.game_id,p.id).game.zone,{lat:43.77,lon:11.25,radius:100,base_x:0,base_y:0});
 execute(db,h,'s','SCATTER',{radius:90,tokens:4,props:2});
 const ps=snapshot(db,p.game_id,p.id);
 assert.deepEqual(ps.game.zone,{lat:43.77,lon:11.25,radius:90,base_x:0,base_y:0});
 assert.equal(ps.entities,undefined);assert.equal(ps.props,undefined);assert.equal(ps.tokens,undefined);
 db.close();
});
