import fs from 'node:fs';
import {fog} from './fog.js';

const LOOKS={thisMen:{image:'/thisman.png',sound:'/go-to-sleep.wav'},ciochins:{image:'/ciochins.jpg',sound:'/sword.wav'}};
const figure='data:image/png;base64,'+fs.readFileSync(new URL('../public/ciochins-run.png',import.meta.url)).toString('base64');

export const entityOf=(db,g)=>db.prepare('SELECT id FROM entities WHERE game_id=? LIMIT 1').get(g)?.id;
export const lookOf=(db,g)=>LOOKS[entityOf(db,g)];

export function runner(w,h,rng=Math.random){
 const side=rng()<.5?-1:1,height=h*(.55+rng()*.2),width=height*.34,x=w*(.2+rng()*.4),y=h*.95-height;
 const copy=(shift,opacity)=>`<image href="${figure}" x="${Math.round(x-side*shift*width)}" y="${Math.round(y)}" width="${Math.round(width)}" height="${Math.round(height)}" opacity="${opacity}"/>`;
 return `<defs><filter id="speed" x="-60%" width="220%"><feGaussianBlur stdDeviation="${Math.round(width*.07)} 1"/></filter></defs><g filter="url(#speed)" transform="rotate(${side*12} ${Math.round(x+width/2)} ${Math.round(y+height)})">${copy(1.1,.15)}${copy(.6,.3)}${copy(0,.75)}</g>`;
}

export const apparition=(db,g,w,h)=>(entityOf(db,g)==='ciochins'?runner(w,h):'')+fog(w,h);
