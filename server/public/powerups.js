// Negozio power-up, avvisi e ascolto nascosto.
const el=(tag,props={})=>Object.assign(document.createElement(tag),props);
const act=(t,p)=>window.liberateAction?.(t,p);
document.head.append(el('style',{textContent:'#powerBtn{position:fixed;right:12px;bottom:70px;z-index:900}#power{width:min(440px,92vw);max-height:85vh;background:#19171c;color:#eee;border:1px solid #6b454b;border-radius:14px}#power div{display:flex;gap:6px;align-items:center;margin:8px 0}#power span{flex:1}#power input{width:100%}#toasts{position:fixed;left:8px;right:8px;top:8px;z-index:999;display:grid;gap:6px}#toasts p{margin:0;padding:12px;background:#3b2a55;color:#fff;border-radius:8px}'}));
const who=el('select'),list=el('section'),text=el('input',{placeholder:'Testo per messaggio o prova falsa',maxLength:200}),money=el('b');
const dialog=el('dialog',{id:'power'}),toasts=el('div',{id:'toasts'}),open=el('button',{id:'powerBtn',textContent:'⚡ Power-up',hidden:true,onclick:()=>dialog.showModal()});
const extra=el('details',{hidden:true}),shadowMoney=el('b'),shadowList=el('section');
extra.append(el('summary',{textContent:'Altro'}),shadowMoney,shadowList);
dialog.append(el('h2',{textContent:'Power-up'}),money,who,text,list,extra,el('button',{textContent:'Chiudi',onclick:()=>dialog.close()}));
document.body.append(open,dialog,toasts);
let seen=null,last='';
window.addEventListener('liberate:state',e=>{const s=e.detail.state,shop=s.shop;
 open.hidden=!shop;
 for(const n of s.notices||[]){seen??=new Set();if(seen.has(n.id))continue;seen.add(n.id);const t=el('p',{textContent:n.text});toasts.append(t);navigator.vibrate?.(200);setTimeout(()=>t.remove(),12000)}
 if(!shop||JSON.stringify(shop)===last)return;last=JSON.stringify(shop);
 money.textContent=shop.credits===undefined?'I power-up te li dà il Centralinista.':'Crediti: '+shop.credits;
 const chosen=who.value;who.hidden=!shop.recipients;who.replaceChildren(...(shop.recipients||[]).map(r=>new Option('Regala a: '+r.name,r.id)));if(chosen)who.value=chosen;
 list.replaceChildren(...shop.items.map(i=>{const row=el('div');row.append(el('span',{textContent:(i.gift?'Per un giocatore · ':'')+i.label+(i.owned?' (ne hai '+i.owned+')':'')}));
  if(i.canBuy)row.append(el('button',{textContent:'Compra '+i.cost,onclick:()=>act('BUY',{item:i.id,target:who.value})}));
  if(i.canUse&&i.id!=='PATCH-LINK')row.append(el('button',{textContent:'Usa',disabled:!i.owned,onclick:()=>act('USE',{item:i.id,text:text.value})}));return row}));
 if(!shop.items.length)list.textContent='Non hai power-up.';
 // Solo per l'Impostore diventato Centralinista: chiuso di default, per non farsi vedere.
 extra.hidden=!shop.shadow;if(!shop.shadow)extra.open=false;
 shadowMoney.textContent=shop.shadow?'Budget ombra: '+shop.shadow.credits:'';
 const line=(label,...buttons)=>{const row=el('div');row.append(el('span',{textContent:label}),...buttons);return row};
 shadowList.replaceChildren(...(shop.shadow?[
  ...shop.shadow.items.map(i=>line(i.label+' · hai '+i.owned,el('button',{textContent:'Compra '+i.cost,onclick:()=>act('BUY',{item:i.id})}),el('button',{textContent:'Usa',disabled:!i.owned,onclick:()=>act('USE',{item:i.id,text:text.value})}))),
  ...Object.entries({'GHOST-FRAME':2,'NOISE-BLEED':1,'DROP-CALL':2,DELAY:1,'BREACH-NUDGE':3}).map(([item,cost])=>line(item,el('button',{textContent:'Attiva '+cost,disabled:shop.shadow.credits<cost,onclick:()=>act('SHADOW',{item})})))
 ]:[]));
});
// Ascolto: i due in chiamata inviano il microfono all'Impostore con una connessione separata.
const peers=new Map();
const send=(id,to,data)=>window.liberateSend({type:'tap_signal',id,to,data});
function peer(id,other){const pc=new RTCPeerConnection({iceServers:window.liberateIce?.()||[]});peers.set(other,pc);pc.onicecandidate=v=>v.candidate&&send(id,other,{ice:v.candidate});return pc}
window.onTap=async m=>{
 if(m.type==='tap_end'){for(const pc of peers.values())pc.close();peers.clear();document.querySelectorAll('audio.tap').forEach(a=>a.remove());return}
 if(m.type==='tap_start'){const stream=window.liberateStream?.();if(!stream)return;const pc=peer(m.id,m.to);stream.getTracks().forEach(t=>pc.addTrack(t,stream));await pc.setLocalDescription(await pc.createOffer());send(m.id,m.to,{sdp:pc.localDescription});return}
 const {sdp,ice}=m.data||{};let pc=peers.get(m.from);
 if(sdp?.type==='offer'){pc=peer(m.id,m.from);pc.ontrack=v=>{const a=el('audio',{className:'tap',autoplay:true,srcObject:v.streams[0]});document.body.append(a);a.play().catch(()=>{})};await pc.setRemoteDescription(sdp);await pc.setLocalDescription(await pc.createAnswer());send(m.id,m.from,{sdp:pc.localDescription})}
 else if(sdp)await pc?.setRemoteDescription(sdp);
 else if(ice)await pc?.addIceCandidate(ice).catch(()=>{});
};
