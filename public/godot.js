const button=Object.assign(document.createElement('button'),{type:'button',textContent:'Copia codice Godot'});
button.onclick=async()=>{
 const code=location.origin+'#'+sessionStorage.getItem('liberateToken');
 try{await navigator.clipboard.writeText(code);button.textContent='Copiato: in Godot premi F1'}
 catch{prompt('Copia il codice e in Godot premi F1',code)}
};
document.querySelector('.side-bottom').prepend(button);
const byId=id=>document.getElementById(id);
const byText=text=>[...document.querySelectorAll('button')].find(b=>!b.hidden&&b.textContent===text);
window.onRemote=({cmd,target,a,b})=>({
 call:()=>window.liberateCall(target),
 accept:()=>byId('accept').click(),
 hang:()=>byId('hang').click(),
 mute:()=>byId('mute').click(),
 patch:()=>window.liberateSend({type:'call_patch',a,b}),
 unpatch:()=>window.liberateSend({type:'call_end',id:target}),
 group:()=>byText('Entra nella chiamata')?.click(),
 groupMute:()=>(byText('Muta microfono')||byText('Riattiva microfono'))?.click()
})[cmd]?.();
setInterval(()=>{
 const open=!byId('callbox').hidden,groupMute=byText('Muta microfono')||byText('Riattiva microfono');
 window.liberateSend?.({type:'call_status',
  call:open?{title:byId('calltitle').textContent,state:byId('callstate').textContent,incoming:!byId('accept').hidden,muted:byId('mute').textContent==='Riattiva audio'}:null,
  group:byText('Entra nella chiamata')?'join':groupMute?groupMute.textContent:''});
},500);
