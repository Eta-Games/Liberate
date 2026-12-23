import os from 'node:os';

export function startRegistry(db,hostOnline){
 const url=process.env.REGISTRY_URL,base=process.env.PUBLIC_BASE_URL||process.env.PUBLIC_URL;
 if(!url||!base)return;
 const announce=()=>{
  const invites=db.prepare("SELECT r.game_id,r.invite FROM room_invites r JOIN games g ON g.id=r.game_id WHERE g.phase='LOBBY'").all().filter(r=>hostOnline(r.game_id)).map(r=>r.invite);
  fetch(new URL('/servers',url),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.REGISTRY_KEY},body:JSON.stringify({base,name:process.env.SERVER_NAME||os.hostname(),invites}),signal:AbortSignal.timeout(5000)})
   .then(r=>{if(!r.ok)console.error('Lista server: errore '+r.status)})
   .catch(e=>console.error('Lista server: '+e.message));
 };
 setInterval(announce,15000).unref();
}
