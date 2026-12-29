import {unlockVoice,startVoice,stopVoice} from './relay.js';
const join=document.createElement('button'),mute=document.createElement('button'),sounds=document.createElement('div');
join.textContent='Entra nella chiamata';
mute.textContent='Muta microfono';
const peers=new Map();
let mic=null,active=false;

function drop(id){
 const peer=peers.get(id);
 if(!peer)return;
 peer.pc.close();
 peer.audio.remove();
 peers.delete(id);
}
function leave(){
 if(mic)stopVoice();
 for(const id of [...peers.keys()])drop(id);
 mic?.getTracks().forEach(t=>t.stop());
 mic=null;
 mute.textContent='Muta microfono';
}
function show(){
 join.hidden=!active||!!mic;
 mute.hidden=!active||!mic;
}
function connect(id){
 drop(id);
 const pc=new RTCPeerConnection({iceServers:window.liberateIce()}),audio=document.createElement('audio');
 audio.autoplay=true;
 sounds.append(audio);
 peers.set(id,{pc,audio});
 mic.getTracks().forEach(t=>pc.addTrack(t,mic));
 pc.onicecandidate=e=>e.candidate&&window.liberateSend({type:'group_signal',to:id,data:{candidate:e.candidate.toJSON()}});
 pc.ontrack=e=>{audio.srcObject=e.streams[0];audio.play().catch(()=>audio.controls=true)};
 return pc;
}
async function describe(id,pc,description){
 await pc.setLocalDescription(description);
 window.liberateSend({type:'group_signal',to:id,data:{description:pc.localDescription}});
}

window.onGroup=async m=>{
 if(!mic)return;
 if(m.type==='group_relay'){startVoice(mic);return}
 if(m.type==='group_members'){
  for(const id of m.ids){const pc=connect(id);await describe(id,pc,await pc.createOffer())}
  return;
 }
 const {description,candidate}=m.data;
 if(description?.type==='offer'){
  const pc=connect(m.from);
  await pc.setRemoteDescription(description);
  await describe(m.from,pc,await pc.createAnswer());
 }
 else if(description)await peers.get(m.from)?.pc.setRemoteDescription(description);
 else await peers.get(m.from)?.pc.addIceCandidate(candidate);
};

join.onclick=async()=>{
 unlockVoice();
 join.disabled=true;
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:true});
  if(active){mic=stream;window.liberateSend({type:'group_join'})}
  else stream.getTracks().forEach(t=>t.stop());
 }catch(e){alert('Microfono non disponibile: '+e.message)}
 join.disabled=false;
 show();
};
mute.onclick=()=>{
 const tracks=mic.getAudioTracks(),on=!tracks[0].enabled;
 tracks.forEach(t=>t.enabled=on);
 mute.textContent=on?'Muta microfono':'Riattiva microfono';
};

export function groupControls(box,on){
 if(!join.isConnected)box.append(join,mute,sounds);
 active=on;
 if(!on)leave();
 show();
}
window.addEventListener('liberate:disconnected',()=>{leave();show()});
