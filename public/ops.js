import {drawStreet,drawZone,toLatLon} from '/satmap.js';
const $=id=>document.getElementById(id);
const page=location.pathname.split('/')[2]||'overview';
const names={overview:'Panoramica',settings:'Impostazioni',cameras:'Telecamere',evidence:'Tabellone prove',radar:'Radar & utenti',comms:'Comunicazioni'};
document.querySelectorAll('[data-view]').forEach(el=>el.classList.toggle('view-active',el.dataset.view.split(' ').includes(page)));
document.querySelectorAll('[data-nav]').forEach(el=>{if(el.dataset.nav===page)el.setAttribute('aria-current','page')});
if($('crumb'))$('crumb').textContent=names[page]||names.overview;
const action=(type,payload={})=>window.liberateAction?.(type,payload);
let state,online=[],selected=null;
const telemetry={noise:[],delta:[],stability:[]},lastPositions=new Map();let latestLatency=0;
function pushMetric(key,value){const values=telemetry[key];values.push(Math.max(0,Math.min(100,value)));if(values.length>32)values.shift()}
function drawMetric(id,values,color){const c=$(id);if(!c)return;const w=Math.max(1,c.clientWidth),h=Math.max(1,c.clientHeight),d=Math.min(devicePixelRatio||1,1.5);if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}const x=c.getContext('2d');x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,w,h);x.strokeStyle='#ffffff12';x.lineWidth=1;for(let i=1;i<4;i++){const y=h*i/4;x.beginPath();x.moveTo(0,y);x.lineTo(w,y);x.stroke()}if(!values.length)return;x.strokeStyle=color;x.lineWidth=2;x.beginPath();values.forEach((v,i)=>{const px=values.length<2?w/2:i/(values.length-1)*w,py=h-4-v/100*(h-8);i?x.lineTo(px,py):x.moveTo(px,py)});x.stroke()}
function updateTelemetry(s){
 const cutoff=Date.now()-60000,alerts=(s.activity||[]).filter(e=>e.created>=cutoff&&e.type==='ENTITY_WARNING').length,bleed=(s.activity||[]).filter(e=>e.created>=cutoff&&e.type==='NOISE').reduce((n,e)=>n+(e.payload.intensity||0),0);
 const noise=Math.min(100,alerts*18+bleed);let delta=0;
 for(const p of s.players||[]){if(!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;const old=lastPositions.get(p.id);if(old)delta=Math.max(delta,Math.hypot(p.x-old.x,p.y-old.y));lastPositions.set(p.id,{x:p.x,y:p.y})}
 pushMetric('noise',noise);pushMetric('delta',Math.min(100,delta));pushMetric('stability',Math.max(0,100-Math.max(0,latestLatency-80)*.45));
 if($('noiseValue'))$('noiseValue').textContent=Math.round(noise)+'%';if($('deltaValue'))$('deltaValue').textContent=Math.round(delta)+' m';if($('stabilityValue'))$('stabilityValue').textContent=Math.round(telemetry.stability.at(-1)||100)+'%';
 drawMetric('noiseChart',telemetry.noise,'#d78a73');drawMetric('deltaChart',telemetry.delta,'#79d2a0');drawMetric('stabilityChart',telemetry.stability,'#edcc77');
}
window.addEventListener('liberate:ping',e=>{latestLatency=e.detail.ms; if(state)updateTelemetry(state)});
if(page==='cameras'){
 const canvas=$('staticCanvas'),ctx=canvas.getContext('2d',{alpha:false});
 canvas.width=240;canvas.height=135;
 const img=ctx.createImageData(240,135);
 function noise(){for(let i=0;i<img.data.length;i+=4){const c=Math.random()*180;img.data[i]=c;img.data[i+1]=c*.91;img.data[i+2]=c*.9;img.data[i+3]=255}ctx.putImageData(img,0,0)}
 noise();setInterval(()=>{if(!document.hidden&&canvas.offsetParent)noise()},150);
 for(let i=1;i<=4;i++){
  const n=String(i).padStart(2,'0'),b=document.createElement('button');
  b.innerHTML='<span>CAM '+n+'</span><small>OFFLINE</small>';
  b.classList.toggle('selected',i===1);b.onclick=()=>{$('cameraChannel').textContent=n;document.querySelectorAll('#cameraChannels button').forEach(x=>x.classList.toggle('selected',x===b))};
  $('cameraChannels').append(b);
 }
}
if(page==='evidence'){
 $('addEvidence').onclick=()=>$('evidenceDialog').showModal();
 $('cancelEvidence').onclick=()=>$('evidenceDialog').close();
 $('evidenceForm').onsubmit=e=>{e.preventDefault();if(action('ADD_EVIDENCE',{title:$('evidenceTitle').value,description:$('evidenceDescription').value,category:$('evidenceCategory').value})){
  $('evidenceForm').reset();$('evidenceDialog').close()
 }};
}
let placing=false,inputsSynced=false,scatterKey='',scale=1,pan={x:0,y:0},points=[],mapDrag=null,mapFitted=false;
const canvas=$('radarCanvas'),ctx=canvas?.getContext('2d');
function mapSize(){return {w:canvas.clientWidth,h:canvas.clientHeight}}
let baseDrag=null,previewR=null,resizing=false;
const radiusNow=()=>previewR??state?.game.radius_m;
const canEdit=()=>!!state&&(state.me.is_admin||state.me.role==='centralinista');
function nearRing(x,y){const r=radiusNow();if(!r||!canEdit())return false;const [bx,by]=screen(state.game.base_x,state.game.base_y);return Math.abs(Math.hypot(x-bx,y-by)-r*unit())<14}
function outsideAt(x,y){const r=radiusNow();return (state.players||[]).some(p=>p.alive&&p.gps_at&&Date.now()-p.gps_at<15000&&Number.isFinite(p.x)&&Math.hypot(p.x-x,p.y-y)>r)}
function zoomAt(f,sx,sy){const [wx,wy]=world(sx,sy);scale=Math.max(.008,Math.min(8,scale*f));const [nx,ny]=screen(wx,wy);pan.x+=sx-nx;pan.y+=sy-ny;requestMap()}
function unit(){const {w,h}=mapSize();return Math.min(w,h)/130*scale}
function screen(x,y){const {w,h}=mapSize(),u=unit();return [w/2+pan.x+x*u,h/2+pan.y-y*u]}
function world(x,y){const {w,h}=mapSize(),u=unit();return [(x-w/2-pan.x)/u,-(y-h/2-pan.y)/u]}
function marker(x,y,color,label,kind,id){
 const [sx,sy]=screen(x,y);const {w,h}=mapSize();if(sx<0||sy<0||sx>w||sy>h)return;
 points.push({sx,sy,kind,id,label});ctx.fillStyle=color;ctx.strokeStyle='#0a1112';ctx.lineWidth=2;ctx.beginPath();
 if(kind==='prop'){ctx.moveTo(sx,sy-7);ctx.lineTo(sx+7,sy);ctx.lineTo(sx,sy+7);ctx.lineTo(sx-7,sy);ctx.closePath()}
 else if(kind==='token'){ctx.rect(sx-5,sy-5,10,10)}
 else if(kind==='entity'){ctx.moveTo(sx,sy-8);ctx.lineTo(sx+8,sy+6);ctx.lineTo(sx-8,sy+6);ctx.closePath()}
 else{ctx.arc(sx,sy,kind==='base'?9:6,0,Math.PI*2)}
 ctx.fill();ctx.stroke();ctx.font='12px system-ui';ctx.lineWidth=3;ctx.strokeText(label,sx+11,sy+4);ctx.fillStyle='#fff';ctx.fillText(label,sx+11,sy+4);
 if(selected?.id===id){ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.arc(sx,sy,12,0,Math.PI*2);ctx.stroke()}
}
function drawMap(){
 if(!canvas)return;const {w,h}=mapSize();if(!w||!h)return;
 const d=Math.min(devicePixelRatio||1,2);if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
 ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#0d1718';ctx.fillRect(0,0,w,h);points=[];
 const u=unit();let step=10*u;while(step<40)step*=5;const [ox,oy]=screen(0,0);
 const g=state?.game,sat=g?.origin_lat!=null;
 if(sat){drawStreet(ctx,{lat:g.origin_lat,lon:g.origin_lon,base_x:g.base_x,base_y:g.base_y},{w,h,toScreen:screen,toWorld:world,u});ctx.fillStyle='rgba(30,0,8,.12)';ctx.fillRect(0,0,w,h)}
 if(!sat){ctx.strokeStyle='#24403d';ctx.lineWidth=1;
 ctx.beginPath();for(let x=((ox%step)+step)%step;x<w;x+=step){ctx.moveTo(x,0);ctx.lineTo(x,h)}
 for(let y=((oy%step)+step)%step;y<h;y+=step){ctx.moveTo(0,y);ctx.lineTo(w,y)}ctx.stroke();
 ctx.strokeStyle='#426159';ctx.beginPath();ctx.moveTo(ox,0);ctx.lineTo(ox,h);ctx.moveTo(0,oy);ctx.lineTo(w,oy);ctx.stroke();}
 const angle=performance.now()/2200,rad=Math.max(w,h)*.8;
 const grad=ctx.createRadialGradient(ox,oy,0,ox,oy,rad);grad.addColorStop(0,'#5dbe8b20');grad.addColorStop(1,'#5dbe8b00');
 ctx.fillStyle=grad;ctx.beginPath();ctx.moveTo(ox,oy);ctx.arc(ox,oy,rad,angle-.28,angle);ctx.closePath();ctx.fill();
 if(!state)return;
 const radius=radiusNow();
 if(radius){const [bx,by]=screen(state.game.base_x,state.game.base_y);drawZone(ctx,{w,h,cx:bx,cy:by,r:radius*u});
  if(canEdit()){ctx.fillStyle='#ffc857';ctx.strokeStyle='#0a1112';ctx.lineWidth=2;ctx.beginPath();ctx.arc(bx+radius*u,by,8,0,Math.PI*2);ctx.fill();ctx.stroke();
   const text=Math.round(radius)+' m';ctx.font='bold 13px system-ui';ctx.lineWidth=4;ctx.strokeText(text,bx+radius*u+12,by-8);ctx.fillStyle='#fff';ctx.fillText(text,bx+radius*u+12,by-8)}}
 marker(state.game.base_x,state.game.base_y,'#c7d9d3','Base','base','base');
 for(const p of state.players||[])if(p.alive&&p.gps_at&&Date.now()-p.gps_at<15000&&Number.isFinite(p.x)&&Number.isFinite(p.y))
  marker(p.x,p.y,p.out_left!=null?'#ff2b4e':'#78e3b2',p.out_left!=null?p.name+' · FUORI '+p.out_left+' s':p.name,'player',p.id);
 if(state.game.phase!=='LOBBY')for(const e of state.entities||[])marker(e.x,e.y,'#b36bff','Entità','entity','entity');
 if(baseDrag?.moved){const [tx,ty]=screen(baseDrag.x,baseDrag.y);ctx.strokeStyle=outsideAt(baseDrag.x,baseDrag.y)?'#ff2b4e':'#3dff9a';ctx.lineWidth=3;ctx.setLineDash([8,6]);ctx.beginPath();ctx.arc(tx,ty,(radiusNow()||0)*u,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);ctx.beginPath();ctx.arc(tx,ty,7,0,Math.PI*2);ctx.stroke()}
 ctx.fillStyle=sat?'#fff':'#8da99e';ctx.font='11px Consolas, monospace';ctx.fillText('N ↑  ·  '+'10 m / griglia',12,h-12);
}
if(canvas&&page==='radar'){
 for(const id of ['lobbyRadius','scatterRadius'])$(id).addEventListener('input',e=>{const r=Number(e.target.value);if(r>=20&&r<=5000){previewR=r;fitMap();requestMap()}});
 setInterval(()=>{if(!document.hidden)drawMap()},1000);
 window.addEventListener('liberate:tile',requestMap);new ResizeObserver(requestMap).observe(canvas);
 $('zoomIn').onclick=()=>{const {w,h}=mapSize();zoomAt(1.5,w/2,h/2)};$('zoomOut').onclick=()=>{const {w,h}=mapSize();zoomAt(1/1.5,w/2,h/2)};
 $('fitMap').onclick=()=>{fitMap();selected=null;selection(null);requestMap()};
 canvas.onpointerdown=e=>{const box=canvas.getBoundingClientRect();if(!placing&&nearRing(e.clientX-box.left,e.clientY-box.top)){resizing=true;canvas.setPointerCapture(e.pointerId);return}
  if(!placing&&canEdit()&&state.game.origin_lat!=null){const [bx,by]=screen(state.game.base_x,state.game.base_y),px=e.clientX-box.left,py=e.clientY-box.top;
   if(Math.hypot(px-bx,py-by)<16){baseDrag={px,py,x:state.game.base_x,y:state.game.base_y,moved:false};canvas.setPointerCapture(e.pointerId);return}}mapDrag={x:e.clientX,y:e.clientY,px:pan.x,py:pan.y,moved:false};canvas.setPointerCapture(e.pointerId)};
 canvas.onpointermove=e=>{const box=canvas.getBoundingClientRect(),mx=e.clientX-box.left,my=e.clientY-box.top;
  if(resizing){const [bx,by]=screen(state.game.base_x,state.game.base_y);previewR=Math.max(20,Math.min(5000,Math.round(Math.hypot(mx-bx,my-by)/unit()/10)*10));$('lobbyRadius').value=$('scatterRadius').value=previewR;requestMap();return}
  if(baseDrag){if(Math.hypot(mx-baseDrag.px,my-baseDrag.py)>4)baseDrag.moved=true;[baseDrag.x,baseDrag.y]=world(mx,my);requestMap();return}
  if(!mapDrag&&!placing)canvas.style.cursor=nearRing(mx,my)?'ew-resize':'';if(!mapDrag)return;const dx=e.clientX-mapDrag.x,dy=e.clientY-mapDrag.y;if(Math.hypot(dx,dy)>4)mapDrag.moved=true;if(mapDrag.moved){pan.x=mapDrag.px+dx;pan.y=mapDrag.py+dy;requestMap()}};
 canvas.onpointerup=e=>{if(baseDrag){const d=baseDrag,g=state.game;baseDrag=null;
   if(!d.moved){selected=points.find(p=>p.kind==='base')||null;selection(selected)}
   else if(outsideAt(d.x,d.y))$('originStatus').textContent=$('lobbyStatus').textContent='Base non spostata: un giocatore resterebbe fuori dal cerchio.';
   else{const o=toLatLon({lat:g.origin_lat,lon:g.origin_lon,base_x:g.base_x,base_y:g.base_y},d.x,d.y);action('SET_ORIGIN',{lat:o.lat,lon:o.lon,source:'manual'})}
   requestMap();return}if(resizing){resizing=false;
   if(state.game.phase==='LOBBY'&&state.me.is_admin)$('saveLobbySettings').onclick();else $('scatterStatus').textContent='Raggio '+previewR+' m: premi «Spargi» per applicarlo.';
   return}if(!mapDrag)return;if(!mapDrag.moved){const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  if(placing){const g=state.game,[wx,wy]=world(x,y),o=toLatLon({lat:g.origin_lat,lon:g.origin_lon,base_x:g.base_x,base_y:g.base_y},wx,wy);
   placing=false;canvas.style.cursor='';$('placeOrigin').classList.remove('selected');
   if(confirm('Spostare la base qui ('+o.lat.toFixed(6)+', '+o.lon.toFixed(6)+')?'))action('SET_ORIGIN',{lat:o.lat,lon:o.lon,source:'manual'});mapDrag=null;return}
  selected=points.find(p=>Math.hypot(p.sx-x,p.sy-y)<15)||null;selection(selected)
 }mapDrag=null};
 canvas.onpointercancel=()=>{mapDrag=null;resizing=false;baseDrag=null};
 canvas.addEventListener('wheel',e=>{e.preventDefault();const box=canvas.getBoundingClientRect();zoomAt(e.deltaY>0?.8:1.25,e.clientX-box.left,e.clientY-box.top)},{passive:false});
 $('scatter').onclick=()=>{
  if(!state?.game.origin_set){$('scatterStatus').textContent='Imposta prima il riferimento GPS.';return}
  if(!confirm('Rigenerare token, prop e posizione dei mostri? Le posizioni attuali e i token raccolti vengono azzerati.'))return;
  action('SCATTER',{radius:Number($('scatterRadius').value),tokens:Number($('scatterTokens').value),props:Number($('scatterProps').value)});
 };
 $('originAuto').onchange=()=>action('ORIGIN_AUTO',{enabled:$('originAuto').checked});
 $('setOriginCoords').onclick=()=>{
  const m=$('originCoords').value.trim().match(/^(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)$/);
  const lat=m&&Number(m[1].replace(',','.')),lon=m&&Number(m[2].replace(',','.'));
  if(!m||Math.abs(lat)>89||Math.abs(lon)>180){$('originStatus').textContent='Coordinate non valide: usa il formato 43.7696, 11.2558';return}
  action('SET_ORIGIN',{lat,lon,source:'manual'});$('originCoords').value='';
 };
 $('placeOrigin').onclick=()=>{
  if(!state?.game.origin_set){$('originStatus').textContent='Imposta prima una base con la posizione o le coordinate.';return}
  placing=!placing;canvas.style.cursor=placing?'crosshair':'';$('placeOrigin').classList.toggle('selected',placing);
  if(placing)$('originStatus').textContent='Clicca sulla mappa dove vuoi la base.';
 };
 $('setOrigin').onclick=()=>window.liberatePcPosition();
}
let mapFrame=0;
function requestMap(){if(!mapFrame)mapFrame=requestAnimationFrame(()=>{mapFrame=0;drawMap()})}
function fitMap(){
 if(!canvas||!state)return;
 const r=radiusNow(),bx=state.game.base_x,by=state.game.base_y;
 const list=[{x:bx,y:by},...(r?[{x:bx-r,y:by-r},{x:bx+r,y:by+r}]:[]),
  ...(state.players||[]).filter(p=>p.gps_at&&Date.now()-p.gps_at<15000)];
 const xs=list.map(p=>p.x).filter(Number.isFinite),ys=list.map(p=>p.y).filter(Number.isFinite);
 if(!xs.length)return;
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const {w,h}=mapSize();if(!w||!h)return;
 scale=Math.max(.008,Math.min(3,Math.min(w/Math.max(30,maxX-minX+30),h/Math.max(30,maxY-minY+30))*130/Math.min(w,h)));
 const u=unit();pan={x:-(minX+maxX)/2*u,y:(minY+maxY)/2*u};
}
function selection(p){
 const box=$('mapSelection');if(!box)return;box.replaceChildren();
 if(!p){box.textContent='Seleziona un punto sulla mappa.';return}
 const title=document.createElement('b');title.textContent=p.label;box.append(title);
 const detail=document.createElement('p');detail.textContent={player:'Giocatore con posizione recente',prop:'Oggetto di scena',token:'Token da raccogliere',entity:'Entità simulata',base:'Base di gioco'}[p.kind];box.append(detail);
 if(p.kind==='player'&&p.id!==state?.me.id&&state?.game.phase!=='LOBBY'){const b=document.createElement('button');b.className='primary';b.textContent='Chiama';b.disabled=!online.includes(p.id);b.onclick=()=>window.liberateCall?.(p.id);box.append(b)}
}
window.addEventListener('liberate:state',e=>{
 state=e.detail.state;online=e.detail.online||[];
 updateTelemetry(state);
 const lobbyActive=state.game.phase==='LOBBY';document.body.classList.toggle('pre-game',lobbyActive);
 $('navRadarLabel').textContent=lobbyActive?'Posizione':'Radar & utenti';
 if($('crumb'))$('crumb').textContent=page==='radar'&&lobbyActive?'Posizione':names[page]||names.overview;
 if($('radarPageTitle'))$('radarPageTitle').textContent=lobbyActive?'Posizione':'Radar & utenti';
 if($('radarPageDescription'))$('radarPageDescription').textContent=lobbyActive?'Imposta la base, chiedi la posizione ai telefoni e controlla che il GPS sia affidabile.':'Mappa locale della partita, prop, entità e posizioni condivise.';
 for(const link of document.querySelectorAll('[data-nav]'))link.hidden=lobbyActive&&!['overview','settings','radar'].includes(link.dataset.nav);
 if(lobbyActive&&!['overview','settings','radar'].includes(page)){location.replace('/central');return}
 $('lobbyOptions').hidden=!lobbyActive;
 summary(state);
 const lobby=$('preGameLobby');
 if(lobby){
  lobby.hidden=!lobbyActive;
  if(lobbyActive){
   const radius=$('lobbyRadius'),props=$('lobbyProps'),tokens=$('lobbyTokens');
   if(document.activeElement!==radius)radius.value=state.game.radius_m||100;
   if(document.activeElement!==props)props.value=state.game.prop_count??6;
   if(document.activeElement!==tokens)tokens.value=state.game.token_count??12;
   for(const [id,value] of [['lobbyDuration',state.game.round_minutes??30],['lobbyPropTime',state.game.prop_respawn_seconds??120],['lobbyCoinMinute',state.game.coin_per_minute??1],['lobbyCoinProp',state.game.coin_per_prop??2],['lobbyCoinClue',state.game.coin_per_clue??1]])if(document.activeElement!==$(id))$(id).value=value;
   const guests=state.players.filter(p=>online.includes(p.id));
   $('lobbyCount').textContent=guests.length+' telefoni online · '+state.players.length+' iscritti';
   $('startRound').disabled=!state.game.origin_set||guests.length<3;
   $('saveLobbySettings').disabled=!state.me.is_admin;
   if(!state.game.origin_set&&guests.length<3)$('lobbyStatus').textContent='Imposta il riferimento GPS e collega almeno tre telefoni ('+guests.length+'/3 online).';
   else if(!state.game.origin_set)$('lobbyStatus').textContent='Imposta prima il riferimento GPS dalla pagina Posizione.';
   else if(guests.length<3)$('lobbyStatus').textContent='Round in attesa: servono tre telefoni online ('+guests.length+'/3).';
   else $('lobbyStatus').textContent='Lobby pronta. Puoi avviare il round.';
  }
 }
 if(!resizing&&!['lobbyRadius','scatterRadius'].includes(document.activeElement?.id))previewR=null;
 if(page==='radar'){if(!placing){const g=state.game;$('originStatus').textContent=g.origin_set?'Riferimento impostato · '+g.origin_lat.toFixed(5)+', '+g.origin_lon.toFixed(5):'In attesa di una posizione affidabile (PC o telefono)'}
  $('originAuto').checked=!!state.game.origin_auto;
  const fix=(state.activity||[]).find(e=>e.type==='ORIGIN_CORRECTED');
  $('originAutoNote').textContent=fix?'Ultima correzione: base spostata di '+fix.payload.meters+' m con '+fix.payload.players+' telefono/i alle '+new Date(fix.created).toLocaleTimeString('it-IT'):(state.game.origin_auto?'Si attiva quando un giocatore con check-in approvato condivide il GPS con buona precisione, durante l’Atto 1.':'Correzione automatica disattivata.');
  const link=$('originLink');link.hidden=!state.game.origin_set;if(state.game.origin_set)link.href='https://www.google.com/maps?q='+state.game.origin_lat+','+state.game.origin_lon;const key=state.game.radius_m+':'+(state.tokens||[]).map(t=>t.id+t.x+t.y).join();if(!mapFitted||key!==scatterKey){fitMap();mapFitted=true;scatterKey=key}
  const tp=state.token_progress||{total:0,collected:0};
  $('scatterStatus').textContent=state.game.radius_m?('Area attiva: raggio '+state.game.radius_m+' m · token raccolti '+tp.collected+'/'+tp.total):(state.game.origin_set?'Area non ancora generata.':'Imposta prima il riferimento GPS.');
  if(state.game.radius_m&&!inputsSynced){inputsSynced=true;$('scatterRadius').value=state.game.radius_m;$('scatterTokens').value=tp.total;$('scatterProps').value=state.props.length}}
});
if($('saveLobbySettings'))$('saveLobbySettings').onclick=()=>{
 const radius=Number($('lobbyRadius').value),props=Number($('lobbyProps').value),tokens=Number($('lobbyTokens').value),roundMinutes=Number($('lobbyDuration').value),propRespawnSeconds=Number($('lobbyPropTime').value),coinPerMinute=Number($('lobbyCoinMinute').value),coinPerProp=Number($('lobbyCoinProp').value),coinPerClue=Number($('lobbyCoinClue').value);
 if(action('LOBBY_SETTINGS',{radius,props,tokens,roundMinutes,propRespawnSeconds,coinPerMinute,coinPerProp,coinPerClue}))$('settingsStatus').textContent='Impostazioni salvate.';
};
if($('startRound'))$('startRound').onclick=()=>{
 if(!confirm('Avviare il round? I ruoli verranno assegnati e gli oggetti distribuiti nel raggio scelto.'))return;
 if(action('START_ROUND'))$('lobbyStatus').textContent='Avvio round…';
};

// Avvisa il Centralinista quando qualcuno raccoglie un prop.
let lastProp;
window.addEventListener('liberate:state',e=>{const t=e.detail.state.prop_taken,id=t?.id??0;
 if(lastProp!==undefined&&id>lastProp){const n=document.createElement('div');n.setAttribute('role','status');n.textContent='📦 '+(t.name||'Qualcuno')+' ha raccolto un prop';n.style.cssText='position:fixed;right:16px;top:16px;z-index:999;padding:14px 18px;background:#8a5a12;color:#fff;border-radius:8px';document.body.append(n);setTimeout(()=>n.remove(),8000)}
 lastProp=id});

function summary({game:g,flow_settings:f}){
 const rows=[['Base GPS',g.origin_set?'Impostata':'Da impostare'],['Raggio',(g.radius_m||100)+' m'],['Prop',g.prop_count],['Token',g.token_count],['Ricarica prop',g.prop_respawn_seconds+' s'],['Monete (minuto, prop, indizio)',[g.coin_per_minute,g.coin_per_prop,g.coin_per_clue].join(', ')],
  ...(f?[['Ricerca per atto',f.act+' min'],['Briefing in sede',f.base+' min'],['Briefing a distanza',f.remote+' min'],['Eventi per briefing',f.events],['Tempo per decidere',f.decide+' s']]:[])];
 $('lobbySummary')?.replaceChildren(...rows.map(([name,value])=>{const row=document.createElement('div');row.append(Object.assign(document.createElement('dt'),{textContent:name}),Object.assign(document.createElement('dd'),{textContent:value}));return row}));
}
for(const input of document.querySelectorAll('#lobbyOptions input'))input.onchange=()=>{$('settingsStatus').textContent='';$('saveLobbySettings').onclick()};

// Richiesta di posizione ai telefoni, con tempo di risposta e precisione.
if($('askGps')){
 let asked=0;const replies=new Map();
 $('askGps').onclick=()=>{
  if(!window.liberateSend?.({type:'gps_request'})){$('askStatus').textContent='Non connesso al server.';return}
  asked=performance.now();replies.clear();$('askResults').replaceChildren();$('askStatus').textContent='Richiesta inviata, attendo i telefoni…';
 };
 window.addEventListener('liberate:gps-reply',({detail:r})=>{
  const seconds=((performance.now()-asked)/1000).toFixed(1);
  const text=r.ok?'±'+Math.round(r.accuracy)+' m in '+seconds+' s · '+(r.accuracy<=25?'affidabile':'troppo imprecisa'):'nessuna posizione: '+r.error;
  replies.set(r.player,r.name+': '+text);
  $('askResults').replaceChildren(...[...replies.values()].map(t=>Object.assign(document.createElement('p'),{textContent:t})));
  $('askStatus').textContent=replies.size+' telefoni hanno risposto.';
 });
}
