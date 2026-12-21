import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,seed,authenticate,execute,snapshot} from '../src/game.js';
test('handoff, BLE con token e arrivo dell’Impostore',()=>{
 const db=openDB(),{tokens,id}=seed(db),a=k=>authenticate(db,tokens[k]),h=a('host'),e=a('e1'),i=a('impostor');
 db.prepare("UPDATE players SET gps_at=1000,y=0,x=CASE WHEN id LIKE '%-e1' THEN 100 ELSE 200 END").run();
 db.prepare('UPDATE players SET inside_base=1 WHERE id=?').run(i.id);
 assert.throws(()=>execute(db,h,'h','HANDOFF',{target:i.id},1000));
 const token=snapshot(db,id,e.id).me.ble_token;
 execute(db,i,'k','BLE_CONFIRM',{token,rssi:-50,ageMs:0,foreground:true},1000);
 assert.equal(a('e1').alive,0);
 db.prepare("UPDATE games SET phase='LAST_MAN_STANDING',vote_deadline=9000").run();
 assert.throws(()=>execute(db,i,'far','ARRIVE',{},1000));
 db.prepare('UPDATE players SET x=0 WHERE id=?').run(i.id);
 execute(db,i,'near','ARRIVE',{},1000);
 assert.equal(db.prepare('SELECT phase FROM games').get().phase,'GAME_OVER_IMPOSTOR');
});
