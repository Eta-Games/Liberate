import sharp from 'sharp';
export const isGodot=ws=>!!ws.godot;
export const preferBrowser=list=>list.find(w=>!isGodot(w))||list[0];
export const godotPhoto=data=>sharp(data).resize(640,360,{fit:'cover'}).jpeg({quality:80}).toBuffer();
