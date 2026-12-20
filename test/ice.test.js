import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize,fetchCloudflare,createIce} from '../src/ice.js';

const cf={iceServers:[
 {urls:['stun:stun.cloudflare.com:3478','stun:stun.cloudflare.com:53']},
 {urls:['turn:turn.cloudflare.com:3478?transport=udp','turn:turn.cloudflare.com:53?transport=udp','turns:turn.cloudflare.com:443?transport=tcp'],username:'u',credential:'c'}
]};
const ok=body=>async()=>({ok:true,status:200,json:async()=>body});
const quiet={error(){}};

test('normalize drops browser-blocked port 53 and accepts an object',()=>{
 const r=normalize(cf.iceServers);
 assert.deepEqual(r[0].urls,['stun:stun.cloudflare.com:3478']);
 assert.deepEqual(r[1].urls,['turn:turn.cloudflare.com:3478?transport=udp','turns:turn.cloudflare.com:443?transport=tcp']);
 assert.equal(normalize({urls:'turn:x:3478',username:'a',credential:'b'}).length,1);
});
test('fetchCloudflare calls the generate-ice-servers endpoint with a bearer token and ttl',async()=>{
 let seen;
 const r=await fetchCloudflare({keyId:'KEY',token:'TOK',ttl:600},async(url,o)=>{seen={url,o};return ok(cf)()});
 assert.equal(seen.url,'https://rtc.live.cloudflare.com/v1/turn/keys/KEY/credentials/generate-ice-servers');
 assert.equal(seen.o.headers.Authorization,'Bearer TOK');
 assert.equal(JSON.parse(seen.o.body).ttl,600);
 assert.equal(r[1].username,'u');
});
test('fetchCloudflare rejects HTTP errors and answers without credentials',async()=>{
 await assert.rejects(fetchCloudflare({keyId:'k',token:'t',ttl:600},async()=>({ok:false,status:403})),/403/);
 await assert.rejects(fetchCloudflare({keyId:'k',token:'t',ttl:600},ok({iceServers:[{urls:['stun:a:1']}]})),/credenziali/);
});
test('without Cloudflare keys it serves STUN or ICE_SERVERS_JSON and never calls the network',async()=>{
 let calls=0;const f=async()=>{calls++};
 const a=createIce({},f,quiet);await a.refresh();
 assert.match(a.state.servers[0].urls[0],/^stun:/);
 const b=createIce({ICE_SERVERS_JSON:'[{"urls":"turn:t:1"}]'},f,quiet);await b.refresh();
 assert.equal(b.state.servers[0].urls,'turn:t:1');assert.equal(calls,0);
});
test('refresh publishes new credentials by bumping the version and keeps the old ones on failure',async()=>{
 const ice=createIce({TURN_KEY_ID:'k',TURN_KEY_API_TOKEN:'t'},ok(cf),quiet);
 const v=ice.state.version;await ice.refresh();
 assert.equal(ice.state.version,v+1);assert.ok(ice.state.servers.some(s=>s.username));
 const bad=createIce({TURN_KEY_ID:'k',TURN_KEY_API_TOKEN:'t'},async()=>{throw Error('rete')},quiet);
 const before=bad.state.servers;await bad.refresh();
 assert.equal(bad.state.servers,before);assert.equal(bad.state.version,1);
});
