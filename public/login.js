const $=id=>document.getElementById(id);
const inviteMatch=location.pathname.match(/^\/join\/([A-Za-z0-9_-]{32})$/);
const invite=inviteMatch?.[1];
const error=$('error'),nameInput=$('displayName');
try{nameInput.value=localStorage.getItem('liberateName')||''}catch{}
function playerName(){
 if(!nameInput.reportValidity())throw Error('Inserisci un nome.');
 return nameInput.value.trim();
}
function remember(name){try{localStorage.setItem('liberateName',name)}catch{}}
async function post(path,data){
 const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),cache:'no-store'});
 const result=await r.json();if(!r.ok)throw Error(result.error||'Connessione non disponibile.');return result;
}
$('create').onsubmit=async e=>{
 e.preventDefault();$('createButton').disabled=true;error.textContent='';
 try{const room=await post('/rooms',{});sessionStorage.setItem('liberateToken',room.token);location.replace('/central')}
 catch(e){error.textContent=e.message||'Impossibile creare la lobby.'}finally{$('createButton').disabled=false}
};
async function join(){
 $('joinButton').disabled=true;error.textContent='';
 try{
  const name=playerName();
  const room=await post('/rooms/join',{invite,name});remember(name);
  sessionStorage.setItem('liberateToken',room.token);sessionStorage.setItem('liberateJoinedInvite',invite);
  location.replace('/player');
 }catch(e){error.textContent=(e.message==='La partita è già iniziata.'||e.message?.includes('round già iniziato'))?'Questo link è del round precedente. Chiedi all’host PC il link della lobby attuale.':e.message||'Impossibile entrare nella lobby.'}
 finally{$('joinButton').disabled=false}
}
$('join').onsubmit=e=>{
 e.preventDefault();
 if(invite){join();return}
 try{
  const url=new URL($('inviteLink').value.trim());
  if(!['http:','https:'].includes(url.protocol)||!/^\/join\/[A-Za-z0-9_-]{32}$/.test(url.pathname)||url.username||url.password)throw Error();
  location.assign(url.origin+url.pathname);
 }catch{error.textContent='Incolla un link di invito valido.'}
};
if(invite){
 $('create').hidden=true;$('inviteLabel').hidden=true;$('inviteLink').hidden=true;$('inviteLink').required=false;
 $('loginTitle').textContent='Entra nella lobby';
 $('loginDescription').textContent='Scegli il nome con cui vuoi partecipare alla partita.';
 if(/Android/i.test(navigator.userAgent)){
  const appLink=document.createElement('a');appLink.textContent='Apri nell’app Android';
  appLink.href='liberate://join?link='+encodeURIComponent(location.origin+location.pathname);
  appLink.className='app-link';$('join').after(appLink);
 }
 (async()=>{
  if(sessionStorage.getItem('liberateJoinedInvite')===invite&&sessionStorage.getItem('liberateToken')){
   const r=await fetch('/session',{headers:{Authorization:'Bearer '+sessionStorage.getItem('liberateToken')},cache:'no-store'}).catch(()=>null);
   if(r?.ok){location.replace('/player');return}
  }
  if(nameInput.value.trim().length>=2)await join();
 })();
}
// Vibrazione al tocco e scossa sugli errori (iPhone ignora la vibrazione).
document.querySelectorAll('.login-card button').forEach(b=>b.addEventListener('click',()=>navigator.vibrate?.(35)));
new MutationObserver(()=>{if(!error.textContent)return;navigator.vibrate?.([90,50,90]);const c=document.querySelector('.login-card');c.style.animation='none';c.classList.remove('shake');void c.offsetWidth;c.style.animation='';c.classList.add('shake')}).observe(error,{childList:true});
