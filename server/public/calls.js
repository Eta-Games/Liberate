// Pannello di analisi durante le chiamate: spettrogramma della voce vera più segnali finti di scena.
const box=document.getElementById('callbox');
const panel=document.createElement('div');panel.className='sigint';
panel.innerHTML='<div class="sigint-head"><span data-f="freq"></span><span data-f="time"></span></div><canvas width="320" height="110" aria-label="Spettrogramma della chiamata"></canvas><canvas width="320" height="34" aria-hidden="true"></canvas><div class="sigint-head"><span data-f="db"></span><span data-f="note"></span></div>';
box.querySelector('#callstate').after(panel);
const [spec,wave]=panel.querySelectorAll('canvas'),sc=spec.getContext('2d'),wc=wave.getContext('2d');
const field=n=>panel.querySelector('[data-f="'+n+'"]');
const notes=['PORTANTE STABILE','ECO ANOMALO','FREQUENZA FANTASMA','RUMORE DI FONDO','SECONDA VOCE?','PACCHETTI PERSI','SEGNALE DEBOLE'];
let audio,analyser,data,sources=new Map(),timer,started=0,blip=null,frame=0;
function attach(){
 const streams=window.liberateStreams?.()||{};
 for(const stream of [streams.mic,streams.remote]){
  if(!stream||sources.has(stream)||!stream.getAudioTracks().length)continue;
  const node=audio.createMediaStreamSource(stream);node.connect(analyser);sources.set(stream,node);
 }
}
function draw(){
 frame++;attach();
 const lost=/perso|riconnessione/i.test(document.getElementById('callstate').textContent);
 analyser.getByteFrequencyData(data);
 if(!blip&&Math.random()<.02)blip={row:10+Math.random()*90,left:8+Math.random()*30,drift:Math.random()*1.6-.8,note:notes[Math.floor(Math.random()*notes.length)]};
 const w=spec.width,h=spec.height;sc.drawImage(spec,-2,0);
 let level=0;
 for(let y=0;y<h;y+=2){
  const voice=data[Math.floor((1-y/h)*data.length*.7)]||0;level+=voice;
  let v=lost?Math.random()*230:Math.max(voice,Math.random()*55+(y>h*.8?30:0));
  if(blip&&Math.abs(y-blip.row)<3)v=Math.max(v,190+Math.random()*60);
  sc.fillStyle=lost?`rgb(${v},${v},${v})`:`hsl(${Math.max(0,160-v*.65)} 80% ${Math.min(62,v/4)}%)`;sc.fillRect(w-2,y,2,2);
 }
 wc.clearRect(0,0,wave.width,wave.height);wc.strokeStyle=lost?'#ff5468':'#78e3b2';wc.beginPath();
 const amp=2+level/(h/2)/10;
 for(let x=0;x<=wave.width;x+=4){const y=17+Math.sin(x/9+frame/2)*amp*Math.random()*1.6;x?wc.lineTo(x,y):wc.moveTo(x,y)}
 wc.stroke();
 if(blip){blip.row+=blip.drift;if(--blip.left<=0)blip=null}
 if(frame%8===0){
  field('freq').textContent=(446+Math.random()*.2).toFixed(3)+' MHz';
  field('db').textContent=(lost?'---':Math.round(-92+level/(h/2)/4+Math.random()*6))+' dBm';
  field('note').textContent=lost?'SEGNALE PERSO':blip?.note||'IN ASCOLTO';
  const s=Math.floor((Date.now()-started)/1000);field('time').textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
 }
}
function start(){
 if(timer)return;
 audio=new AudioContext();analyser=audio.createAnalyser();analyser.fftSize=256;data=new Uint8Array(analyser.frequencyBinCount);
 audio.resume();started=Date.now();frame=0;sc.clearRect(0,0,spec.width,spec.height);timer=setInterval(draw,80);
}
function stop(){
 if(!timer)return;clearInterval(timer);timer=null;blip=null;sources.clear();audio.close();
}
new MutationObserver(()=>box.hidden?stop():start()).observe(box,{attributes:true,attributeFilter:['hidden']});
// Alcuni telefoni avviano l'audio solo dopo un tocco.
box.addEventListener('pointerdown',()=>audio?.state==='suspended'&&audio.resume());
