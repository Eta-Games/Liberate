import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,createRoom,joinRoom,authenticate,execute,snapshot,profiles} from '../src/game.js';
import {initWorker,tick} from '../src/worker.js';
import {teleportPoint} from '../src/thismen.js';
import {deduce,traits,signs} from '../public/signs.js';

test('thisMen never teleports inside a player terror radius or outside the area',()=>{
 const players=[{x:30,y:0},{x:-20,y:40}];
 for(let i=0;i<2000;i++){
  const q=teleportPoint({players,terror:18,radius:100});assert.ok(q);
  assert.ok(Math.hypot(q.x,q.y)<=100);
  for(const p of players)assert.ok(Math.hypot(q.x-p.x,q.y-p.y)>18);
 }
 assert.equal(teleportPoint({players:[{x:0,y:0}],terror:18,radius:20}),null);
});

test('after teleporting thisMen reaches the player on foot',()=>{
 const db=openDB();initWorker(db);const room=createRoom(db),host=authenticate(db,room.token);
 const g=host.game_id;
 const p=authenticate(db,joinRoom(db,room.invite,'Ada').token);
 db.prepare("DELETE FROM entities WHERE game_id=? AND id<>'thisMen'").run(g);
 db.prepare("UPDATE games SET phase='ACT1',started_at=?,origin_lat=43.77,origin_lon=11.25 WHERE id=?").run(100000,g);
 db.prepare("UPDATE players SET role='centralinista',is_admin=0,inside_base=1 WHERE id=?").run(host.id);
 db.prepare('UPDATE players SET x=50,y=0,gps_at=?,inside_base=0 WHERE id=?').run(100000,p.id);
 db.prepare('UPDATE entities SET x=-50,y=0,next_tick=0,next_tp=1 WHERE game_id=?').run(g);
 const at=()=>db.prepare('SELECT * FROM entities WHERE game_id=?').get(g);
 const gap=()=>Math.hypot(at().x-50,at().y);
 tick(db,100000);assert.ok(gap()>18);
 db.prepare('UPDATE entities SET next_tp=? WHERE game_id=?').run(1e12,g);
 const before=gap();tick(db,103000);assert.ok(Math.abs(before-gap()-2)<1e-6);
 db.close();
});

test('board: signs, links, photos and permissions',()=>{
 const db=openDB(),room=createRoom(db),h=authenticate(db,room.token),p=authenticate(db,joinRoom(db,room.invite,'Ada').token),g=h.game_id;
 db.prepare("UPDATE games SET phase='ACT1' WHERE id=?").run(g);
 db.prepare("INSERT INTO photos(id,game_id,owner,mime,data,created,kind) VALUES('f',?,?,'image/svg+xml',x'00',1,'proof')").run(g,p.id);
 db.prepare("UPDATE players SET role='centralinista',is_admin=0 WHERE id=?").run(h.id);
 const c=db.prepare('SELECT * FROM players WHERE id=?').get(h.id);
 const run=(k,t,a)=>execute(db,c,k,t,a);
 run('1','PIN_PHOTO',{photo:'f',x:1,y:1});run('2','ADD_SIGN',{sign:'nebbia',x:2,y:2});run('3','ADD_SIGN',{sign:'nebbia',x:3,y:3});
 let s=snapshot(db,g,c.id);assert.equal(s.evidence.length,2);
 const [a,b]=['photo','sign'].map(k=>s.evidence.find(e=>e.kind===k).id);
 run('4','LINK_EVIDENCE',{a,b,relation:'yes'});run('5','LINK_EVIDENCE',{a:b,b:a,relation:'no'});
 assert.equal(snapshot(db,g,c.id).links.length,1);
 assert.throws(()=>execute(db,p,'x','ADD_SIGN',{sign:'nebbia',x:1,y:1}));
 assert.equal(snapshot(db,g,p.id).links,undefined);
 run('6','UNPIN_EVIDENCE',{id:b});s=snapshot(db,g,c.id);assert.equal(s.links.length,0);assert.equal(s.evidence.length,1);
 db.close();
});

test('deduction table covers every entity and narrows to thisMen',()=>{
 assert.deepEqual(Object.keys(traits).sort(),profiles.map(p=>p.id).sort());
 for(const t of Object.values(traits))for(const s of t)assert.ok(signs.some(q=>q.id===s));
 assert.deepEqual(deduce(['nebbia','salto'],[]).filter(r=>r.possible).map(r=>r.id),['thisMen']);
});
