// Server ICE per le chiamate WebRTC.
// Priorità: credenziali Cloudflare TURN a tempo > ICE_SERVERS_JSON > solo STUN gratuito.
// Le credenziali vengono create in background: broadcast() legge sempre la cache
// in modo sincrono, quindi la parte di gioco non aspetta mai la rete.
const API='https://rtc.live.cloudflare.com/v1/turn/keys';
const STUN=[{urls:['stun:stun.cloudflare.com:3478','stun:stun.l.google.com:19302']}];

// La porta 53 è bloccata dai browser: se resta nella lista rallenta l'ICE.
export function normalize(servers){
 const list=Array.isArray(servers)?servers:servers?[servers]:[];
 return list.map(s=>({...s,urls:[].concat(s.urls||[]).filter(u=>!/:53(\?|$)/.test(u))})).filter(s=>s.urls.length);
}

export async function fetchCloudflare({keyId,token,ttl},fetchFn=fetch){
 const res=await fetchFn(`${API}/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,{
  method:'POST',
  headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
  body:JSON.stringify({ttl}),
  signal:AbortSignal.timeout(5000)
 });
 if(!res.ok)throw Error('Cloudflare TURN HTTP '+res.status);
 const servers=normalize((await res.json()).iceServers);
 if(!servers.some(s=>s.username))throw Error('Cloudflare TURN: risposta senza credenziali');
 return servers;
}

export function createIce(env=process.env,fetchFn=fetch,log=console){
 const keyId=env.TURN_KEY_ID,token=env.TURN_KEY_API_TOKEN;
 const ttl=Math.max(600,Number(env.TURN_TTL)||14400);
 const fixed=env.ICE_SERVERS_JSON?JSON.parse(env.ICE_SERVERS_JSON):STUN;
 const state={servers:fixed,version:1};
 const cloudflare=Boolean(keyId&&token);
 async function refresh(){
  if(!cloudflare)return state;
  try{state.servers=await fetchCloudflare({keyId,token,ttl},fetchFn);state.version++}
  catch(e){log.error('ICE refresh fallito:',e.message)} // mai stampare il token
  return state;
 }
 let timer;
 return {
  state,refresh,cloudflare,
  start(){if(!cloudflare)return this;refresh();timer=setInterval(refresh,ttl*500);timer.unref();return this},
  stop(){clearInterval(timer)}
 };
}
