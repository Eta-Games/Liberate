let box,last='';
const element=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
const choose=(text,target)=>{const b=element('button',text);b.onclick=()=>window.liberateAction('PICK_CENTRALINISTA',{target});return b};
function close(){box?.remove();box=null;last=''}
function open(){
 close();
 box=document.createElement('div');
 box.style.cssText='position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;background:#0b0b0e;color:#eee;text-align:center;padding:24px;overflow:auto';
 document.body.append(box);
}
window.addEventListener('liberate:state',e=>{
 const {game,me,players}=e.detail.state;
 if(!me.is_admin||game.phase!=='LOBBY'||!game.host_change_target){close();return}
 const drawn=players.find(p=>p.id===game.host_change_target);
 const key=JSON.stringify([drawn?.id,players.map(p=>p.id)]);
 if(box&&key===last)return;
 open();
 last=key;
 const yes=element('button','Sì');
 yes.onclick=()=>box.replaceChildren(element('h2','Scegli il Centralinista'),...players.filter(p=>p.id!==drawn?.id).map(p=>choose(p.name,p.id)));
 box.append(element('h2','Estratto: '+(drawn?.name||'—')),element('p','Volete cambiare Centralinista?'),yes,choose('No',drawn?.id));
});
