// Voce via WebSocket (PCM 16 kHz mono) quando dall'altra parte c'è il Centralinista in Godot.
let ctx,out,source,node,next=0;
export function unlockVoice(){ctx??=new AudioContext();ctx.resume()}
// La voce esce da <audio id="remote">, come con WebRTC: valgono «Muta audio», lo spettrogramma
// e l'uscita delle chiamate (WebAudio su iPhone tace con l'interruttore silenzioso).
function route(){
 out??=ctx.createMediaStreamDestination();
 const audio=document.getElementById('remote');
 if(audio.srcObject!==out.stream){audio.srcObject=out.stream;audio.play().catch(()=>audio.controls=true)}
}
export function startVoice(stream){
 stopVoice();unlockVoice();route();
 source=ctx.createMediaStreamSource(stream);node=ctx.createScriptProcessor(2048,1,1);
 node.onaudioprocess=e=>{
  const input=e.inputBuffer.getChannelData(0),step=ctx.sampleRate/16000,out=new Int16Array(Math.floor(input.length/step));
  for(let i=0;i<out.length;i++)out[i]=Math.max(-1,Math.min(1,input[Math.floor(i*step)]))*32767;
  window.liberateBinary(out.buffer);
 };
 source.connect(node);node.connect(ctx.destination);
}
export function stopVoice(){source?.disconnect();node?.disconnect();source=node=null}
export function playVoice(data){
 if(!ctx)return;
 const pcm=new Int16Array(data.slice(1));if(!pcm.length)return;
 const buffer=ctx.createBuffer(1,pcm.length,16000),channel=buffer.getChannelData(0);
 for(let i=0;i<pcm.length;i++)channel[i]=pcm[i]/32768;
 route();
 const s=ctx.createBufferSource();s.buffer=buffer;s.connect(out);
 next=Math.max(next,ctx.currentTime+.08);if(next>ctx.currentTime+1)next=ctx.currentTime+.08;
 s.start(next);next+=buffer.duration;
}
