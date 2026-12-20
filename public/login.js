function playerName(){
 const input=document.getElementById('displayName');if(!input.reportValidity())throw Error('Inserisci un nome.');
 return input.value.trim();
}
const error=document.getElementById('error');
document.getElementById('serverAddress').value=location.origin;
async function post(base,path,data){const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),cache:'no-store'});const result=await r.json();if(!r.ok)throw Error(result.error||'Connessione non disponibile.');return result}
document.getElementById('create').onsubmit=async e=>{
 e.preventDefault();const button=document.getElementById('createButton');button.disabled=true;error.textContent='';
 try{const room=await post('', '/rooms',{digits:Number(document.getElementById('digits').value),name:playerName()});sessionStorage.setItem('liberateToken',room.token);sessionStorage.setItem('liberateRoomCode',room.code);location.replace('/central')}
 catch(e){error.textContent=e.message||'Impossibile creare la stanza.'}finally{button.disabled=false}
};
document.getElementById('join').onsubmit=async e=>{
 e.preventDefault();const button=document.getElementById('joinButton');button.disabled=true;error.textContent='';
 try{const base=document.getElementById('serverAddress').value.trim().replace(/\/$/,'');const code=document.getElementById('roomCode').value.trim();const room=await post(base,'/rooms/join',{code,name:playerName()});sessionStorage.setItem('liberateToken',room.token);location.replace(room.role==='host'?'/central':'/player')}
 catch(e){error.textContent=e.message||'Impossibile entrare nella stanza.'}finally{button.disabled=false}
};
