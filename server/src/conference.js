import {isGroup} from './flow.js';

export function groupSignal(db,ws,p,a,sockets,send){
 if(!isGroup(db,p.game_id)||!p.alive||p.is_admin)throw Error('Nessuna chiamata di gruppo in corso.');
 if(a.type==='group_join'){
  ws.inGroup=true;
  send(ws,{type:'group_members',ids:sockets.filter(w=>w!==ws&&w.inGroup&&!w.godot).map(w=>w.player.id)});
  const group=sockets.filter(w=>w.inGroup);
  if(group.some(w=>w.godot))for(const w of group)if(!w.godot)send(w,{type:'group_relay'});
 }
 if(a.type==='group_signal'&&ws.inGroup){
  const to=sockets.find(w=>w.inGroup&&w.player.id===a.to);
  if(to)send(to,{type:'group_signal',from:p.id,data:a.data});
 }
}

export function syncGroup(db,sockets,calls,endCall){
 for(const c of [...calls.values()])if(isGroup(db,c.game))endCall(c.id,'Briefing di gruppo');
 for(const w of sockets)if(w.inGroup&&!isGroup(db,w.player.game_id))w.inGroup=false;
}
