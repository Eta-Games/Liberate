import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB,createRoom,joinRoom,authenticate,execute,snapshot} from '../src/game.js';

const TRUE_BASE={lat:43.7696,lon:11.2558},PC_GUESS={lat:43.8000,lon:11.3000};// PC sbagliato di ~4 km
function setup(n=1){
 const db=openDB(),room=createRoom(db,'Operatore'),h=authenticate(db,room.token);
 const ps=[...Array(n)].map((_,i)=>authenticate(db,joinRoom(db,room.invite,'P'+i).token));
 execute(db,h,'o','SET_ORIGIN',PC_GUESS);
 return {db,h,ps};
}
const act1=(db,h)=>{
 db.prepare("UPDATE games SET phase='ACT1' WHERE id=?").run(h.game_id);
 db.prepare("INSERT INTO players(id,game_id,role,token_hash) VALUES('boss',?,'centralinista','boss')").run(h.game_id);
 return db.prepare("SELECT * FROM players WHERE id='boss'").get();
};
const checkin=(db,h,p)=>{execute(db,p,'ci'+p.id,'REQUEST_CHECKIN');execute(db,h,'ap'+p.id,'APPROVE_CHECKIN',{target:p.id})};
const origin=(db,h)=>db.prepare('SELECT * FROM games WHERE id=?').get(h.game_id);
const off=(a,b)=>Math.hypot((a.lon-b.lon)*83000,(a.lat-b.lat)*111000);// metri, approx Firenze
let k=0;const gps=(db,p,pos,accuracy,now=1000)=>execute(db,p,'g'+(k++),'GPS',{...pos,accuracy},now);

test('a verified phone at the base corrects a wrong PC origin',()=>{
 const {db,h,ps:[p]}=setup();checkin(db,h,p);
 gps(db,p,TRUE_BASE,5);
 const g=origin(db,h);
 assert.ok(off({lat:g.origin_lat,lon:g.origin_lon},TRUE_BASE)<1);
 const me=snapshot(db,p.game_id,p.id).me;assert.ok(Math.hypot(me.x,me.y)<1);
 assert.ok(snapshot(db,h.game_id,h.id).activity.some(e=>e.type==='ORIGIN_CORRECTED'&&e.payload.meters>3000));
 db.close();
});

test('scattered items keep their place relative to the base after a correction',()=>{
 const {db,h,ps:[p]}=setup();checkin(db,h,p);
 execute(db,h,'s','SCATTER',{radius:100,tokens:5,props:3});
 const before=snapshot(db,h.game_id,h.id);gps(db,p,TRUE_BASE,5);
 const after=snapshot(db,h.game_id,h.id);
 assert.deepEqual(after.tokens.map(t=>[t.x,t.y]),before.tokens.map(t=>[t.x,t.y]));
 assert.deepEqual(after.entities.map(e=>[e.x,e.y]),before.entities.map(e=>[e.x,e.y]));
 db.close();
});

test('no correction without approval, with poor accuracy, or when the host fixed it manually',()=>{
 let {db,h,ps:[p]}=setup();
 const boss=act1(db,h);
 gps(db,p,TRUE_BASE,5);                                   // not checked in
 assert.equal(origin(db,h).origin_lat,PC_GUESS.lat);
 checkin(db,boss,p);gps(db,p,TRUE_BASE,60);                  // accuracy too poor
 assert.equal(origin(db,h).origin_lat,PC_GUESS.lat);
 execute(db,p,'raw','GPS',{x:3000,y:3000});               // no raw lat/lon
 assert.equal(origin(db,h).origin_lat,PC_GUESS.lat);
 execute(db,boss,'man','SET_ORIGIN',{...PC_GUESS,source:'manual'});
 gps(db,p,TRUE_BASE,5);                                   // manual origin locks auto mode
 assert.equal(origin(db,h).origin_lat,PC_GUESS.lat);
 assert.equal(origin(db,h).origin_auto,0);
 execute(db,boss,'on','ORIGIN_AUTO',{enabled:true});gps(db,p,TRUE_BASE,5);
 assert.ok(off({lat:origin(db,h).origin_lat,lon:origin(db,h).origin_lon},TRUE_BASE)<1);
 db.close();
});

test('no correction after Act 1',()=>{
 const {db,h,ps:[p]}=setup();checkin(db,h,p);db.prepare("UPDATE games SET phase='ACT2' WHERE id=?").run(h.game_id);
 gps(db,p,TRUE_BASE,5);assert.equal(origin(db,h).origin_lat,PC_GUESS.lat);db.close();
});

test('phones that disagree on where the base is do not move it',()=>{
 const {db,h,ps:[a,b]}=setup(2);checkin(db,h,a);checkin(db,h,b);
 act1(db,h);
 gps(db,b,{lat:43.7696+0.001,lon:11.2558},5);            // b alone would correct to its own spot
 const first=origin(db,h).origin_lat;
 gps(db,a,TRUE_BASE,5);                                   // a is ~110 m away from b: ambiguous
 assert.equal(origin(db,h).origin_lat,first);db.close();
});

test('small differences between phones do not make the base jitter',()=>{
 const {db,h,ps:[a,b]}=setup(2);checkin(db,h,a);checkin(db,h,b);
 act1(db,h);
 gps(db,a,TRUE_BASE,4);const fixed=origin(db,h).origin_lat;
 gps(db,b,{lat:43.76978,lon:11.2558},10);                // ~20 m away, within tolerance
 assert.equal(origin(db,h).origin_lat,fixed);db.close();
});
