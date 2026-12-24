import fs from 'node:fs';
import {fog} from './fog.js';
import {smoke} from './pacciani.js';

const LOOKS={thisMen:{image:'/thisman.png',sound:'/go-to-sleep.wav'},ciochins:{image:'/ciochins.jpg',sound:'/sword.wav'},pacciani:{image:'/pacciani.jpg'},gnomo:{image:'/gnomo.jpg'}};
const png=name=>'data:image/png;base64,'+fs.readFileSync(new URL('../public/'+name,import.meta.url)).toString('base64');
const figure=png('ciochins-run.png'),gnome=png('gnomo-run.png');

export const entityOf=(db,g)=>db.prepare('SELECT id FROM entities WHERE game_id=? LIMIT 1').get(g)?.id;
export const lookOf=(db,g)=>LOOKS[entityOf(db,g)];

export function runner(w,h,rng=Math.random){
 const side=rng()<.5?-1:1,height=h*(.3+rng()*.1),width=height*.34;
 const x=side<0?w*(.08+rng()*.14):w*(.92-rng()*.14)-width,y=h*(.3+rng()*.12);
 const lines=Array.from({length:22},()=>{
  const length=width*(1+rng()*2.5),start=x+width/2-(side>0?length:0),top=y+height*(.05+rng()*.9);
  return `<rect x="${Math.round(start)}" y="${Math.round(top)}" width="${Math.round(length)}" height="${(1+rng()*h*.004).toFixed(1)}" fill="url(#trail${side>0?'R':'L'})" opacity="${(.25+rng()*.45).toFixed(2)}"/>`;
 }).join('');
 const trail=(id,from,to)=>`<linearGradient id="trail${id}"><stop offset="0" stop-color="#14110f" stop-opacity="${from}"/><stop offset="1" stop-color="#14110f" stop-opacity="${to}"/></linearGradient>`;
 const copy=(shift,opacity)=>`<image href="${figure}" x="${Math.round(x-side*shift*width)}" y="${Math.round(y)}" width="${Math.round(width)}" height="${Math.round(height)}" opacity="${opacity}"/>`;
 return `<defs>${trail('R',0,1)}${trail('L',1,0)}<filter id="speed" x="-80%" width="260%"><feGaussianBlur stdDeviation="${(width*.035).toFixed(1)} .6"/></filter></defs><g style="mix-blend-mode:multiply">${lines}<g filter="url(#speed)" transform="rotate(${side*10} ${Math.round(x+width/2)} ${Math.round(y+height)})">${copy(1.3,.12)}${copy(.65,.25)}${copy(0,.8)}</g></g>`;
}

export const apparition=(db,g,w,h)=>({ciochins:runner,pacciani:smoke,gnomo:()=>''}[entityOf(db,g)]||fog)(w,h);

export function dwarf(w,h,rng=Math.random){
 const height=h*.32,width=height*.4;
 return `<image href="${gnome}" x="${Math.round(w*(.15+rng()*.6))}" y="${Math.round(h*.92-height)}" width="${Math.round(width)}" height="${Math.round(height)}" opacity=".7"/>`;
}

export function shrunkPhoto(db,g,data){
 const match=entityOf(db,g)==='gnomo'&&typeof data==='string'&&data.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
 const bytes=match&&Buffer.from(match[1],'base64');
 return bytes&&bytes.length<=1500000?bytes:undefined;
}

export function selfieFile(name){
 if(!/^selfie_segmentation[\w]*\.(js|wasm|tflite|binarypb|data)$/.test(name))return;
 const mime=name.endsWith('.js')?'text/javascript':name.endsWith('.wasm')?'application/wasm':'application/octet-stream';
 try{return {mime,data:fs.readFileSync(new URL('../node_modules/@mediapipe/selfie_segmentation/'+name,import.meta.url))}}catch{}
}
