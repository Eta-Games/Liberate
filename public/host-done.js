let box,last='';
const element=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
window.addEventListener('liberate:state',e=>{
 const {game,me,central,players}=e.detail.state;
 if(game.phase==='LOBBY'&&game.host_change_deadline){
  const drawn=players.find(p=>p.id===game.host_change_target);
  document.getElementById('lobbyStatus').textContent='Centralinista estratto: '+(drawn?.name||'—')+'. In attesa della scelta sui telefoni.';
  document.getElementById('startRound').disabled=true;
 }
 if(!me.is_admin||game.phase==='LOBBY'){box?.remove();box=null;last='';return}
 if(box&&central?.name===last)return;
 last=central?.name;
 box?.remove();
 box=document.createElement('div');
 box.style.cssText='position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;background:#0b0b0e;color:#eee;text-align:center;padding:24px';
 const exit=element('button','Esci');
 exit.onclick=()=>document.getElementById('logout').click();
 box.append(element('h1','Partita avviata'),element('p','Il Centralinista è '+(central?.name||'—')+'.'),exit);
 document.body.append(box);
});
