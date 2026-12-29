import os from 'node:os';

const URL_LISTA='https://liberate-lobby.eta-games-liberate.workers.dev',KEY='aae123b01791663b13933a342f5486c4';

export function startRegistry(db,hostOnline){
 const base=process.env.PUBLIC_BASE_URL||process.env.PUBLIC_URL;
 if(!URL_LISTA||!base)return;
 const announce=()=>{
  const invites=db.prepare("SELECT r.game_id,r.invite FROM room_invites r JOIN games g ON g.id=r.game_id WHERE g.phase='LOBBY'").all().filter(r=>hostOnline(r.game_id)).map(r=>r.invite);
  fetch(new URL('/servers',URL_LISTA),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+KEY},body:JSON.stringify({base,name:process.env.SERVER_NAME||os.hostname(),invites}),signal:AbortSignal.timeout(5000)})
   .then(r=>{if(!r.ok)console.error('Lista server: errore '+r.status)})
   .catch(e=>console.error('Lista server: '+e.message));
 };
 setInterval(announce,15000).unref();
}
