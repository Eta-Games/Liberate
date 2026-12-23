import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,seed,authenticate,execute,snapshot} from '../src/game.js';
import {initWorker} from '../src/worker.js';
test('acquisto alla base, angelo custode, cooldown e prova falsa',()=>{
 const db=openDB(),{tokens,id}=seed(db);initWorker(db);const a=k=>authenticate(db,tokens[k]),now=1000;
 db.prepare("UPDATE games SET wallet=50,shadow_wallet=50").run();
 db.prepare("UPDATE players SET gps_at=1000,inside_base=0,y=0,x=CASE WHEN id LIKE '%-e1' THEN 100 WHEN id LIKE '%-e2' THEN -100 ELSE 200 END").run();
 assert.throws(()=>execute(db,a('e1'),'no','BUY',{item:'ANGEL'},now),/Centralinista/);
 assert.throws(()=>execute(db,a('host'),'far','BUY',{item:'ANGEL',target:a('e1').id},now),/briefing/);
 execute(db,a('host'),'b','BUY',{item:'ANGEL',target:a('e1').id,inCall:true},now);execute(db,a('e1'),'u','USE',{item:'ANGEL'},now);
 const kill=(k,who)=>execute(db,a('impostor'),k,'BLE_CONFIRM',{target:a(who).id,rssi:-50,ageMs:0,foreground:true},now);
 kill('k1','e1');assert.equal(a('e1').alive,1);
 assert.throws(()=>kill('k2','e1'),/aspettare/);
 execute(db,a('impostor'),'n','BUY',{item:'NOCOOL'},now);execute(db,a('impostor'),'nu','USE',{item:'NOCOOL'},now);
 kill('k3','e1');assert.equal(a('e1').alive,0);
 execute(db,a('impostor'),'f','BUY',{item:'FAKE'},now);execute(db,a('impostor'),'fu','USE',{item:'FAKE',text:'Impronta'},now);
 assert.ok(snapshot(db,id,a('host').id).evidence.some(e=>e.title==='Impronta'));
});
