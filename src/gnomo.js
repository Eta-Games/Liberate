import sharp from 'sharp';
import {fileURLToPath} from 'node:url';
import {depthMap,peopleMask,sizeOf} from './vision.js';

const GNOME=fileURLToPath(new URL('../public/gnomo-run.png',import.meta.url));
const WRENCH=fileURLToPath(new URL('../public/gnomo-cagna.png',import.meta.url));
const SIZE=256;

const small=(photo,size)=>sharp(photo).resize(size,size,{fit:'fill'}).removeAlpha().raw().toBuffer();
const grow=(map,from,w,h)=>sharp(map,{raw:{width:from,height:from,channels:1}}).resize(w,h,{fit:'fill'}).toColourspace('b-w').raw().toBuffer();

function hidingSpot(depth,width,height){
 const spots=[],half=Math.max(3,Math.round(width/2));
 for(let base=Math.round(SIZE*.56);base<SIZE*.9;base+=6)for(let x=half+4;x<SIZE-half-4;x+=2){
  const top=base-height;
  for(const side of [-1,1]){
   const ground=depth[base*SIZE+x+side*half];
   const at=row=>depth[Math.min(SIZE-1,row)*SIZE+x+side*half];
   if(at(base+9)-ground<4||ground-at(base-9)<2)continue;
   let hidden=0,visible=0,total=0,near=0;
   for(let y=top;y<base-4;y+=3)for(let dx=1;dx<=half;dx+=2){
    const behind=depth[y*SIZE+x-side*dx],free=depth[y*SIZE+x+side*dx];
    total++;
    if(behind>ground+9){hidden++;near+=behind-ground}
    if(free<=ground+9)visible++;
   }
   if(hidden/total<.3||visible/total<.55)continue;
   spots.push({x,base,z:ground+7,score:Math.min(near/hidden,80)*(hidden+visible)/total*(.5+Math.random())});
  }
 }
 return spots.sort((a,b)=>b.score-a.score)[0];
}

async function wrenchLayers(w,h){
 const width=Math.round(w*.16);
 const turned=await sharp(WRENCH).resize(width).rotate(Math.floor(Math.random()*360),{background:'#0000'}).png().toBuffer();
 const size=await sharp(turned).metadata();
 const flat=await sharp(turned).resize(size.width,Math.round(size.height*.55),{fit:'fill'}).modulate({brightness:.85}).png().toBuffer();
 const shadow=await sharp(flat).ensureAlpha().linear([0,0,0,.7],[0,0,0,0]).blur(2).png().toBuffer();
 const left=Math.round(w*(.4+Math.random()*.2)-size.width/2),top=Math.round(h*(.82+Math.random()*.08)-size.height*.28);
 const place=(input,dy)=>({input,left:Math.max(0,left),top:Math.max(0,Math.min(h-Math.round(size.height*.55),top+dy))});
 return [place(shadow,Math.round(w*.006)),place(flat,0)];
}

export async function hideGnome(bytes){
 const photo=await sharp(bytes).rotate().removeAlpha().toColourspace('srgb').jpeg({quality:92}).toBuffer();
 const {width:w,height:h}=await sharp(photo).metadata();
 const original=await sharp(photo).raw().toBuffer();
 const [depth,people]=await Promise.all([
  small(photo,SIZE).then(depthMap),
  small(photo,sizeOf('people')).then(peopleMask)
 ]);
 const info=await sharp(GNOME).metadata(),height=Math.round(h*.22),width=Math.round(height*info.width/info.height);
 const spot=depth&&width<w/2&&Math.random()<.7&&hidingSpot(depth,width*SIZE/w,Math.round(SIZE*.22));
 let layers;
 if(spot){
  const input=await sharp(GNOME).resize(width,height,{fit:'fill'}).modulate({brightness:.8,saturation:.8}).blur(.5).png().toBuffer();
  layers=[{input,left:Math.max(0,Math.min(w-width,Math.round(spot.x*w/SIZE-width/2))),top:Math.max(0,Math.round(spot.base*h/SIZE)-height)}];
 }
 else layers=await wrenchLayers(w,h);
 const scene=await sharp(photo).composite(layers).removeAlpha().raw().toBuffer();
 const near=spot&&await grow(depth,SIZE,w,h),person=people&&await grow(people,sizeOf('people'),w,h);
 for(let i=0;i<w*h;i++){
  const front=Math.max(near?Math.min(1,Math.max(0,(near[i]-spot.z)*60/255)):0,person?person[i]/255:0);
  if(front)for(let c=0;c<3;c++)scene[i*3+c]+=(original[i*3+c]-scene[i*3+c])*front;
 }
 return sharp(scene,{raw:{width:w,height:h,channels:3}}).jpeg({quality:68}).toBuffer();
}
