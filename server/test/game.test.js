import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,seed,authenticate,execute,segmentDistance} from '../src/game.js';
import {initWorker,tick} from '../src/worker.js';
function setup(){const db=openDB();initWorker(db);const {tokens,id}=seed(db);db.prepare("UPDATE players SET gps_at=1000,x=CASE WHEN role='centralinista' THEN 0 WHEN id LIKE '%-e1' THEN 100 ELSE 200 END,y=0").run();return {db,id,h:authenticate(db,tokens.host),e:authenticate(db,tokens.e1),f:authenticate(db,tokens.e2),i:authenticate(db,tokens.impostor)}}
test('segment catches tunneling',()=>assert.equal(segmentDistance(0,0,10,0,5,1),1));
test('check-in, handoff and idempotency',()=>{const {db,h,e}=setup();assert.throws(()=>execute(db,h,'a','HANDOFF',{target:e.id}));execute(db,e,'b','REQUEST_CHECKIN');execute(db,h,'c','APPROVE_CHECKIN',{target:e.id});const r=execute(db,h,'d','HANDOFF',{target:e.id});assert.deepEqual(execute(db,h,'d','HANDOFF',{target:e.id}),r);assert.throws(()=>execute(db,h,'d','ADVANCE'));db.close()});
test('last survivor and competing vote / arrival',()=>{const {db,id,h,e,f,i}=setup();const ble={foreground:true,rssi:-50,observedAt:1000};execute(db,i,'1','BLE_CONFIRM',{...ble,target:e.id},1000);db.prepare('DELETE FROM powerfx').run();execute(db,i,'2','BLE_CONFIRM',{...ble,target:f.id},1000);assert.equal(db.prepare('SELECT phase FROM games WHERE id=?').get(id).phase,'LAST_MAN_STANDING');const entity=db.prepare('SELECT id FROM entities WHERE game_id=? LIMIT 1').get(id).id;execute(db,h,'3','VOTE',{entity},1001);assert.throws(()=>execute(db,i,'4','BLE_CONFIRM',{...ble,target:h.id,arrived:true},1001));db.close()});
test('jitter and delayed ticks remain bounded',()=>{const {db,h}=setup();for(let n=0;n<20;n++){execute(db,h,'gps'+n,'GPS',{x:n%2,y:0},1000+n);tick(db,20000+n*5000)}assert.throws(()=>execute(db,h,'bad','GPS',{x:NaN,y:0}));db.close()});

import {deliver} from '../src/transport-sim.js';
test('packet loss retries do not duplicate purchases',()=>{const {db,h,id}=setup();const r=deliver(db,h,[{key:'buy1',type:'BUY',payload:{item:'BROADCAST',inCall:true}},{key:'buy2',type:'BUY',payload:{item:'BROADCAST',inCall:true}}]);assert.ok(r.lost>0);assert.equal(db.prepare('SELECT wallet FROM games WHERE id=?').get(id).wallet,16);db.close()});
test('arrival wins before vote',()=>{const {db,h,e,f,i,id}=setup();const b={foreground:true,rssi:-50,observedAt:1000};execute(db,i,'a','BLE_CONFIRM',{...b,target:e.id},1000);db.prepare('DELETE FROM powerfx').run();execute(db,i,'b','BLE_CONFIRM',{...b,target:f.id},1000);execute(db,i,'c','BLE_CONFIRM',{...b,target:h.id,arrived:true},1001);assert.throws(()=>execute(db,h,'d','VOTE',{},1002));assert.equal(db.prepare('SELECT phase FROM games WHERE id=?').get(id).phase,'GAME_OVER_IMPOSTOR');db.close()});

