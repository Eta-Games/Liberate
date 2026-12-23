const KEY='aae123b01791663b13933a342f5486c4';
const escape=s=>s.replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');

export class Lobbies{
 servers=new Map();
 list(){
  for(const [base,s] of this.servers)if(s.expires<Date.now())this.servers.delete(base);
  return [...this.servers].flatMap(([base,s])=>s.invites.map(invite=>({name:s.name,link:base+'/join/'+invite})));
 }
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(req.method==='POST'&&path==='/servers'){
   const {base,name,invites}=await req.json();
   const url=new URL(base);
   if(url.protocol!=='https:'||!Array.isArray(invites))return new Response('bad request',{status:400});
   this.servers.set(url.origin,{name:String(name).slice(0,40),invites:invites.filter(i=>/^[A-Za-z0-9_-]{32}$/.test(i)).slice(0,10),expires:Date.now()+45000});
   return new Response('ok');
  }
  if(path==='/servers')return Response.json(this.list(),{headers:{'Cache-Control':'no-store'}});
  if(path!=='/')return new Response('not found',{status:404});
  const links=this.list().map(l=>`<p><a href="${escape(l.link)}">${escape(l.name)}</a></p>`).join('')||'<p>Nessuna lobby aperta.</p>';
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="10"><title>Liberate · Lobby</title><body style="background:#101216;color:#eee;font:22px monospace;text-align:center"><style>a{color:#e05652}</style><h1>Lobby aperte</h1>${links}`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
 }
}

export default{
 fetch(req,env){
  if(req.method==='POST'&&req.headers.get('Authorization')!=='Bearer '+KEY)return new Response('unauthorized',{status:401});
  return env.LOBBIES.get(env.LOBBIES.idFromName('main')).fetch(req);
 }
};
