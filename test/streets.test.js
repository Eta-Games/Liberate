import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGraph,route,walk} from '../src/streets.js';
test('l’Entità segue le strade fino al punto più vicino al giocatore',()=>{
 const roads=buildGraph([[{x:0,y:0},{x:100,y:0},{x:100,y:100}]]);
 const path=route(roads,{x:0,y:0},{x:90,y:60});
 assert.deepEqual([path.at(-1).x,path.at(-1).y],[100,60]);
 const half=walk(path,50).end;assert.deepEqual([half.x,half.y],[50,0]);
 assert.equal(walk(path,500).arrived,true);
});
