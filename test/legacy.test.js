import test from 'node:test';
import assert from 'node:assert/strict';
import {rmSync} from 'node:fs';
import {openDB,seed} from '../src/game.js';
import {initWorker,tick} from '../src/worker.js';
test('un database con le vecchie entità si apre senza errori',()=>{
 const path='legacy-test.sqlite';rmSync(path,{force:true});
 let db=openDB(path);seed(db);
 db.exec("UPDATE entities SET id='SUB-09'; INSERT INTO entities(game_id,id,x,y,next_tick) SELECT game_id,'VOX-0',x,y,0 FROM entities");
 db.close();db=openDB(path);initWorker(db);
 assert.deepEqual(db.prepare('SELECT id FROM entities').all().map(e=>e.id),['thisMen']);
 tick(db,Date.now()+60000);db.close();rmSync(path,{force:true});
});
