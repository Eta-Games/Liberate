// Inoltra i pacchetti audio; il primo byte distingue chi parla (serve a Godot per mixare).
export function relayVoice(ws,data,sockets,calls){
 if(!ws.player||data.length>8192)return;
 const me=ws.player.id,c=[...calls.values()].find(c=>c.relay&&c.accepted&&(c.host===me||c.target===me));
 let to=[];
 if(c){if(c.glitched)return;const ids=[c.host,c.target,c.tap].filter(id=>id&&id!==me);to=sockets.filter(w=>ids.includes(w.player.id))}
 else if(ws.inGroup)to=sockets.filter(w=>w!==ws&&w.inGroup&&(w.godot||ws.godot));
 const packet=Buffer.concat([Buffer.from([sockets.indexOf(ws)&255]),data]);
 for(const w of to)if(w.readyState===1&&w.bufferedAmount<65536)w.send(packet);
}
