import {signs,deduce,names} from '/signs.js';
const $=id=>document.getElementById(id);
const act=(type,payload={})=>window.liberateAction?.(type,payload);
const svgEl=name=>document.createElementNS('http://www.w3.org/2000/svg',name);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const board=$('board'),photoUrls=new Map(),cards=new Map();
let state,key='',busy=false;

function photo(id){
 const img=el('img');img.alt='Foto-prova';img.draggable=false;
 if(!photoUrls.has(id))photoUrls.set(id,fetch('/photos/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+sessionStorage.getItem('liberateToken')},cache:'no-store'})
  .then(r=>{if(!r.ok)throw Error();return r.blob()}).then(b=>URL.createObjectURL(b)).catch(()=>{photoUrls.delete(id);return ''}));
 photoUrls.get(id).then(url=>{if(url)img.src=url});
 img.onclick=()=>window.liberateZoom?.(img.src);
 return img;
}
// Coordinate logiche 900x650, indipendenti dalla dimensione dello schermo.
function logical(left,top,w=160,h=110){
 const clamp=(v,max)=>Math.max(0,Math.min(max,v));
 return {x:clamp(left/Math.max(1,board.clientWidth-w),1)*900,y:clamp(top/Math.max(1,board.clientHeight-h),1)*650};
}
function source(node,data){
 node.draggable=true;node.classList.add('source');
 node.ondragstart=e=>{e.dataTransfer.setData('text/liberate',JSON.stringify(data));e.dataTransfer.effectAllowed='copyMove'};
}
function drop(data,pos){
 if(data.type==='report')act('PIN_EVIDENCE',{id:data.id,...pos});
 if(data.type==='photo')act('PIN_PHOTO',{photo:data.id,...pos});
 if(data.type==='sign')act('ADD_SIGN',{sign:data.id,...pos});
}
const randomPos=()=>({x:60+Math.random()*500,y:200+Math.random()*350});
board.ondragover=e=>{if(e.dataTransfer.types.includes('text/liberate'))e.preventDefault()};
board.ondrop=e=>{
 const raw=e.dataTransfer.getData('text/liberate');if(!raw)return;e.preventDefault();
 const r=board.getBoundingClientRect();drop(JSON.parse(raw),logical(e.clientX-r.left-80,e.clientY-r.top-40));
};

function curve(a,b){
 const dx=Math.max(40,Math.abs(b.x-a.x)/2);
 return `M${a.x},${a.y} C${a.x+dx},${a.y} ${b.x-dx},${b.y} ${b.x},${b.y}`;
}
const pin=(n,out)=>({x:n.offsetLeft+(out?n.offsetWidth:0),y:n.offsetTop+n.offsetHeight/2});
function drawWires(temp){
 const svg=$('wires');svg.replaceChildren();
 for(const link of state.links||[]){
  const a=cards.get(link.a),b=cards.get(link.b);if(!a||!b)continue;
  const from=pin(a,true),to=pin(b,false),d=curve(from,to),g=svgEl('g');g.setAttribute('class','wire '+link.relation);
  for(const cls of ['hit','line']){const p=svgEl('path');p.setAttribute('d',d);p.setAttribute('class',cls);g.append(p)}
  const label=svgEl('text');label.setAttribute('x',(from.x+to.x)/2);label.setAttribute('y',(from.y+to.y)/2-6);
  label.textContent={yes:'C’È',no:'NON C’È',rel:'collegato'}[link.relation];g.append(label);
  // Un clic: C'È -> NON C'È -> rimosso. I fili semplici si rimuovono subito.
  g.onclick=()=>link.relation==='yes'?act('LINK_EVIDENCE',{a:link.a,b:link.b,relation:'no'}):act('UNLINK_EVIDENCE',{id:link.id});
  svg.append(g);
 }
 if(temp){const p=svgEl('path');p.setAttribute('d',temp);p.setAttribute('class','temp');svg.append(p)}
}
function connect(a,b){
 const byId=id=>state.evidence.find(e=>e.id===id),isSign=id=>byId(id)?.kind==='sign';
 act('LINK_EVIDENCE',{a,b,relation:isSign(a)!==isSign(b)?'yes':'rel'});
}
const groups=[['prova','Prove'],['osservazione','Osservazioni'],['evento','Eventi']];
const groupOf=e=>e.photo_id?'foto':e.category==='Osservazione'?'osservazione':e.category==='Evento'?'evento':'prova';
function card(e){
 const n=el('article',undefined,'note '+e.kind);n.dataset.id=e.id;if(e.kind!=='sign')n.classList.add('cat-'+groupOf(e));
 n.append(el('small',e.category),el('b',e.title));
 if(e.description)n.append(el('p',e.description));
 if(e.photo_id)n.append(photo(e.photo_id));
 const close=el('button','×','unpin');close.setAttribute('aria-label','Togli dal tabellone');close.onclick=()=>act('UNPIN_EVIDENCE',{id:e.id});
 const port=el('span',undefined,'port');port.title='Trascina per collegare';
 n.append(close,port);board.append(n);cards.set(e.id,n);
 n.style.left=e.x/900*Math.max(0,board.clientWidth-n.offsetWidth)+'px';
 n.style.top=e.y/650*Math.max(0,board.clientHeight-n.offsetHeight)+'px';
 n.onpointerdown=ev=>{
  if(ev.button!==0||ev.target===close)return;ev.preventDefault();busy=true;
  const wiring=ev.target===port,r=n.getBoundingClientRect(),dx=ev.clientX-r.left,dy=ev.clientY-r.top;
  const image=ev.target.tagName==='IMG'?ev.target:null;
  let moved=false;n.setPointerCapture(ev.pointerId);
  n.onpointermove=m=>{
   const b=board.getBoundingClientRect();if(Math.hypot(m.clientX-ev.clientX,m.clientY-ev.clientY)>4)moved=true;
   if(!moved)return;
   if(wiring)return drawWires(curve(pin(n,true),{x:m.clientX-b.left,y:m.clientY-b.top}));
   n.style.left=Math.max(0,Math.min(board.clientWidth-n.offsetWidth,m.clientX-b.left-dx))+'px';
   n.style.top=Math.max(0,Math.min(board.clientHeight-n.offsetHeight,m.clientY-b.top-dy))+'px';drawWires();
  };
  const end=u=>{
   n.onpointermove=n.onpointerup=n.onpointercancel=null;busy=false;
   if(u.type==='pointerup'&&!moved&&image)window.liberateZoom?.(image.src);
   if(u.type==='pointerup'&&moved){
    if(wiring){const other=document.elementFromPoint(u.clientX,u.clientY)?.closest('.note');if(other&&other!==n)connect(e.id,other.dataset.id)}
    else act('MOVE_EVIDENCE',{id:e.id,...logical(n.offsetLeft,n.offsetTop,n.offsetWidth,n.offsetHeight)});
   }
   key='';render();
  };
  n.onpointerup=n.onpointercancel=end;
 };
}
function suspects(){
 const bySign=new Map();
 for(const l of state.links||[]){
  if(l.relation==='rel')continue;
  const s=state.evidence.find(e=>(e.id===l.a||e.id===l.b)&&e.kind==='sign');if(!s)continue;
  bySign.set(s.sign,(bySign.get(s.sign)||new Set()).add(l.relation));
 }
 const pick=r=>[...bySign].filter(([,v])=>v.size===1&&v.has(r)).map(([k])=>k);
 const list=$('suspectList');list.replaceChildren();
 for(const [sign,v] of bySign)if(v.size>1)list.append(el('li','Contraddizione: '+signs.find(s=>s.id===sign)?.label,'clash'));
 const result=deduce(pick('yes'),pick('no'));
 for(const c of state.clashes||[]){
  const s=state.evidence.find(e=>e.id===c.sign);
  list.append(el('li','«'+s?.title+'» non corrisponde: nella foto non c’è niente di quella descrizione.','clash'));
  for(const id of [c.photo,c.sign])cards.get(id)?.classList.add('mismatch');
 }
 if(state.clashes?.length)$('suspects').open=true;
 if(!result.some(r=>r.possible))list.append(el('li','Nessuna entità combacia: controlla i fili.','clash'));
 for(const r of result)list.append(el('li',(names[r.id]||r.id)+(r.matched?' · '+r.matched+' indizi':''),r.possible?'':'out'));
}
function side(){
 const pending=state.evidence.filter(e=>!e.pinned);$('pendingCount').textContent=pending.length;
 const list=$('pendingEvidence');list.replaceChildren();
 for(const [group,title] of groups){
  const items=pending.filter(e=>groupOf(e)===group);
  list.append(el('h3',title+' ('+items.length+')','group cat-'+group));
  if(!items.length)list.append(el('small','Niente in attesa.'));
  for(const e of items){
  const row=el('div',undefined,'list-note'),b=el('button','Fissa al tabellone');b.onclick=()=>drop({type:'report',id:e.id},randomPos());
  row.append(el('b',e.title),el('small',e.description||e.category),b);source(row,{type:'report',id:e.id});list.append(row);
  }
 }
 const photos=$('photoProofs');photos.replaceChildren();if(!state.photos?.length)photos.textContent='Nessuna foto-prova ricevuta.';
 for(const p of state.photos||[]){
  const who=p.kind==='leak'?'FOTO LEAK · Archivio anonimo':state.players.find(x=>x.id===p.owner)?.name||'Giocatore';
  const row=el('div',undefined,'photo-proof-card'),b=el('button','Fissa al tabellone');b.onclick=()=>drop({type:'photo',id:p.id},randomPos());
  row.append(el('small',who+' · '+new Date(p.created).toLocaleTimeString('it-IT')),photo(p.id),b);source(row,{type:'photo',id:p.id});photos.append(row);
 }
 const log=$('entityLog');log.replaceChildren();
 const events=(state.activity||[]).filter(e=>e.type.startsWith('ENTITY_'));
 if(!events.length)log.textContent='Nessuna attività registrata.';
 for(const e of events){
  const row=el('div',undefined,'list-note'),title='Entità · '+({ENTITY_WARNING:'Avviso',ENTITY_ELIMINATION:'Eliminazione virtuale'}[e.type]||e.type),time=new Date(e.created).toLocaleTimeString('it-IT');
  const b=el('button','Aggiungi come prova');b.onclick=()=>{$('evidenceTitle').value=title;$('evidenceCategory').value='Evento';$('evidenceDescription').value='Evento registrato alle '+time;$('evidenceDialog').showModal()};
  row.append(el('b',title),el('small',time),b);log.append(row);
 }
}
function render(){
 if(!state||busy||!board.clientWidth)return;
 const next=JSON.stringify([state.evidence,state.links,state.activity,state.photos,state.clashes]);if(next===key)return;key=next;
 cards.forEach(n=>n.remove());cards.clear();
 const pinned=state.evidence.filter(e=>e.pinned);$('boardEmpty').hidden=!!pinned.length;$('pinCount').textContent=pinned.length+' schede';
 pinned.forEach(card);drawWires();suspects();side();
}
if(location.pathname.split('/')[2]==='evidence'){
 const sectors=[['In foto',['nebbia','sagoma','marcata','corsa','scia','fumo','bassi']],['In chiamata',['voce','rumore','spada']],['Comportamento',['salto','gps','passi','veloce','lontano','tenace']]];
 for(const [title,ids] of sectors){
  const box=el('div',undefined,'sector');box.append(el('h3',title));
  for(const s of signs.filter(s=>ids.includes(s.id))){const b=el('button',s.label,'sign-chip');b.onclick=()=>drop({type:'sign',id:s.id},randomPos());source(b,{type:'sign',id:s.id});box.append(b)}
  $('signPalette').append(box);
 }
 const tabs=[...document.querySelectorAll('[data-tab]')];
 for(const tab of tabs)tab.onclick=()=>{for(const t of tabs){t.setAttribute('aria-selected',t===tab);$(t.dataset.tab).hidden=t!==tab}};
 document.body.classList.add('evidence-page');
 window.addEventListener('liberate:state',e=>{state=e.detail.state;render()});
 new ResizeObserver(()=>{key='';render()}).observe(board);
}
