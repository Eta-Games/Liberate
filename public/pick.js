let box,last='';
const element=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
window.addEventListener('liberate:state',e=>{
 const {game,me,players}=e.detail.state;
 if(game.phase!=='LOBBY'||!game.host_change_deadline||me.is_admin){box?.remove();box=null;last='';return}
 const drawn=players.find(p=>p.id===game.host_change_target);
 const key=JSON.stringify([drawn?.id,players.map(p=>p.id)]);
 if(box&&key===last)return;
 last=key;
 box?.remove();
 box=document.createElement('div');
 box.style.cssText='position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;background:#0b0b0e;color:#eee;text-align:center;padding:24px;overflow:auto';
 const choose=(text,target)=>{const b=element('button',text);b.onclick=()=>window.liberateAction('PICK_CENTRALINISTA',{target});return b};
 box.append(element('h2','Centralinista: '+(drawn?.name||'—')),element('p','Volete cambiare Centralinista?'),
  ...players.filter(p=>p.id!==drawn?.id).map(p=>choose('Cambia: '+p.name,p.id)),choose('No, inizia la partita',drawn?.id));
 document.body.append(box);
});
