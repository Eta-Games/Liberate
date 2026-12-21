import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,createRoom,joinRoom,authenticate,execute,snapshot,profiles} from '../src/game.js';
import {initWorker,tick} from '../src/worker.js';

function lobby(){
 const db=openDB();initWorker(db);const room=createRoom(db),admin=authenticate(db,room.token);
 const phones=['Ada','Berto','Cora'].map(name=>authenticate(db,joinRoom(db,room.invite,name).token));
 db.prepare('UPDATE players SET online_at=?,inside_base=0').run(100000);
 execute(db,admin,'origin','SET_ORIGIN',{lat:43.77,lon:11.25},100000);
 execute(db,admin,'start','START_ROUND',{},100000);
 return {db,admin:authenticate(db,room.token),phones:phones.map(p=>db.prepare('SELECT * FROM players WHERE id=?').get(p.id)),game:admin.game_id};
}

test('the PC host is outside the phone draw and the Centralinista cannot see hidden roles or the active entity',()=>{
 const {db,admin,phones,game}=lobby();
 const players=db.prepare('SELECT role,inside_base,alive,is_admin FROM players WHERE game_id=? AND is_admin=0').all(game);
 assert.equal(players.filter(p=>p.role==='centralinista').length,1);
 assert.equal(players.filter(p=>p.role==='impostor').length,1);
 assert.equal(players.filter(p=>p.role==='explorer').length,1);
 assert.ok(players.every(p=>p.inside_base===1&&p.alive===1));
 assert.equal(db.prepare('SELECT alive FROM players WHERE id=?').get(admin.id).alive,0);
 const s=snapshot(db,game,players.find(p=>p.role==='centralinista')&&db.prepare("SELECT id FROM players WHERE game_id=? AND role='centralinista'").get(game).id);
 assert.ok(s.players.every(p=>!Object.hasOwn(p,'role')));
 assert.deepEqual(s.entities.map(e=>e.id),['ENTITÀ']);
 assert.equal(s.game.entity_catalog.length,profiles.length);
 assert.equal(Object.hasOwn(s.game,'shadow_wallet'),false);
 const pc=snapshot(db,game,admin.id);assert.equal(pc.me.role,'lobby_host');assert.ok(pc.players.every(p=>!Object.hasOwn(p,'role')));
 db.close();
});

test('the final vote ends with the team victory or the wrong-entity result',()=>{
 for(const correct of [true,false]){
  const {db,admin,game}=lobby();
  execute(db,admin,'act2','ADVANCE',{},100001);execute(db,admin,'act3','ADVANCE',{},100002);
  const actual=db.prepare('SELECT id FROM entities WHERE game_id=?').get(game).id;
  const choice=correct?actual:profiles.find(p=>p.id!==actual).id;
  execute(db,admin,'vote','VOTE',{entity:choice},100003);
  assert.equal(db.prepare('SELECT phase FROM games WHERE id=?').get(game).phase,correct?'VICTORY_TEAM':'GAME_OVER_WRONG_ENTITY');
  db.close();
 }
});

test('the Impostor budget stays private and separate from the team wallet',()=>{
 const {db,admin,phones,game}=lobby(),impostor=phones.find(p=>db.prepare("SELECT role FROM players WHERE id=?").get(p.id).role==='impostor');
 execute(db,impostor,'shadow','SHADOW',{item:'DROP-CALL'},100001);
 execute(db,impostor,'noise','SHADOW',{item:'NOISE-BLEED'},100002);
 const imp=snapshot(db,game,impostor.id),team=snapshot(db,game,admin.id);
 assert.equal(imp.game.shadow_wallet,7);assert.equal(team.game.shadow_wallet,undefined);assert.equal(team.game.wallet,20);
 assert.ok(team.activity.some(e=>e.type==='NOISE_BLEED'));
 db.close();
});

test('the server generates anonymous leak photos during the round',()=>{
 const {db,admin,game}=lobby();tick(db,100001);
 const photos=snapshot(db,game,admin.id).photos;
 assert.equal(photos.length,1);assert.equal(photos[0].kind,'leak');assert.equal(photos[0].owner,'system');
 db.close();
});

test('host PC can hand off the Centralinista role after death without a race duplicate',()=>{
 const {db,admin,phones,game}=lobby();
 const central=db.prepare("SELECT id FROM players WHERE game_id=? AND role='centralinista'").get(game).id;
 const target=phones.find(p=>p.id!==central&&db.prepare("SELECT role FROM players WHERE id=?").get(p.id).role==='explorer');
 db.prepare('UPDATE players SET alive=0 WHERE id=?').run(central);
 const result=execute(db,admin,'handoff-dead','HANDOFF',{target:target.id},100010);
 assert.deepEqual(execute(db,admin,'handoff-dead','HANDOFF',{target:target.id},100011),result);
 assert.equal(db.prepare('SELECT role FROM players WHERE id=?').get(target.id).role,'centralinista');
 assert.equal(db.prepare('SELECT role FROM players WHERE id=?').get(central).role,'explorer');
 db.close();
});

test('Last Man Standing timer ends the round after its deadline',()=>{
 const {db,game}=lobby();
 db.prepare("UPDATE games SET phase='LAST_MAN_STANDING',vote_deadline=101000 WHERE id=?").run(game);
 tick(db,100999);assert.equal(db.prepare('SELECT phase FROM games WHERE id=?').get(game).phase,'LAST_MAN_STANDING');
 tick(db,101000);assert.equal(db.prepare('SELECT phase FROM games WHERE id=?').get(game).phase,'GAME_OVER_VOTE');
 db.close();
});
