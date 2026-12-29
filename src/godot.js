import sharp from 'sharp';
export const isGodot=ws=>!!ws.godot;
export const preferBrowser=list=>list.find(w=>!isGodot(w))||list[0];
export const godotPhoto=data=>sharp(data).resize(640,360,{fit:'cover'}).jpeg({quality:80}).toBuffer();
export function relay(ws,a,list,send){
 if(a.type!==(ws.godot?'remote':'call_status'))return false;
 const others=list.filter(w=>w.player.id===ws.player.id&&isGodot(w)!==ws.godot);
 if(ws.godot&&!others.length)send(ws,{type:'error',error:'Per le chiamate apri la console web su questo PC.'});
 for(const w of others)send(w,a);
 return true;
}
