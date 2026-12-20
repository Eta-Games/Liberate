const token=document.getElementById('accessToken'),error=document.getElementById('error');
document.getElementById('show').onchange=e=>token.type=e.target.checked?'text':'password';
document.getElementById('access').onsubmit=async e=>{
 e.preventDefault();const button=document.getElementById('enter');button.disabled=true;error.textContent='';
 try{
  const value=token.value.trim();const r=await fetch('/session',{headers:{Authorization:'Bearer '+value},cache:'no-store'});
  if(!r.ok)throw Error('Token non valido o sessione scaduta.');
  const s=await r.json();sessionStorage.setItem('liberateToken',value);
  location.replace(s.me.role==='host'?'/central':'/player');
 }catch(e){error.textContent=e.message||'Connessione non disponibile.'}finally{button.disabled=false}
};
