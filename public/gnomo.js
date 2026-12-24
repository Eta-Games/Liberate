let model;
const load=()=>model||=new Promise((done,fail)=>{
 const script=document.createElement('script');
 script.src='/selfie/selfie_segmentation.js';
 script.onload=()=>{
  const m=new window.SelfieSegmentation({locateFile:f=>'/selfie/'+f});
  m.setOptions({modelSelection:0});
  done(m);
 };
 script.onerror=()=>{model=null;fail(Error('modello non caricato'))};
 document.head.append(script);
});

const layer=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});

async function picture(src){
 const image=new Image();
 image.src=src;
 await image.decode();
 return image;
}

async function findPeople(image){
 const segmentation=await load();
 const mask=await new Promise((done,fail)=>{
  segmentation.onResults(r=>done(r.segmentationMask));
  segmentation.send({image}).catch(fail);
 });
 const people=layer(image.width,image.height),context=people.getContext('2d');
 context.drawImage(mask,0,0,people.width,people.height);
 context.globalCompositeOperation='source-in';
 const pixels=context.getImageData(0,0,people.width,people.height);
 for(let i=0;i<pixels.data.length;i+=4)pixels.data[i+3]=pixels.data[i];
 context.globalCompositeOperation='source-over';
 context.putImageData(pixels,0,0);
 const alpha=pixels.data;
 context.clearRect(0,0,people.width,people.height);
 context.drawImage(image,0,0);
 const colors=context.getImageData(0,0,people.width,people.height);
 for(let i=3;i<colors.data.length;i+=4)colors.data[i]=alpha[i];
 context.putImageData(colors,0,0);
 return {people,alpha};
}

const SIZE=256;

async function depthOf(image){
 const small=layer(SIZE,SIZE).getContext('2d',{willReadFrequently:true});
 small.drawImage(image,0,0,SIZE,SIZE);
 const rgba=small.getImageData(0,0,SIZE,SIZE).data;
 let text='';
 for(let i=0;i<rgba.length;i+=8192)text+=String.fromCharCode(...rgba.subarray(i,i+8192));
 const response=await fetch('/depth',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sessionStorage.getItem('liberateToken')},body:JSON.stringify({pixels:btoa(text)})});
 if(!response.ok)throw Error('profondità non disponibile');
 return Uint8Array.from(atob((await response.json()).depth),c=>c.charCodeAt(0));
}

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

function occluder(original,depth,w,h,z){
 const map=layer(SIZE,SIZE),mapContext=map.getContext('2d'),pixels=mapContext.createImageData(SIZE,SIZE);
 depth.forEach((d,i)=>pixels.data.set([d,d,d,255],i*4));
 mapContext.putImageData(pixels,0,0);
 const big=layer(w,h).getContext('2d',{willReadFrequently:true});
 big.drawImage(map,0,0,w,h);
 const near=big.getImageData(0,0,w,h).data,front=new ImageData(new Uint8ClampedArray(original),w,h);
 for(let i=0;i<w*h;i++)front.data[i*4+3]=(near[i*4]-z)*60;
 const result=layer(w,h);
 result.getContext('2d').putImageData(front,0,0);
 return result;
}

function dropWrench(context,thing,w,h){
 const width=w*.16,height=width*thing.height/thing.width;
 context.save();
 context.translate(w*(.4+Math.random()*.2),h*(.82+Math.random()*.08));
 context.scale(1,.55);
 context.rotate(Math.random()*Math.PI*2);
 context.shadowColor='rgba(0,0,0,.7)';
 context.shadowBlur=w*.008;
 context.shadowOffsetY=w*.006;
 context.filter='brightness(.85)';
 context.drawImage(thing,-width/2,-height/2,width,height);
 context.restore();
}

async function hide(data){
 const image=await picture(data),w=image.width,h=image.height;
 const [found,depth]=await Promise.all([findPeople(image).catch(()=>null),depthOf(image).catch(()=>null)]);
 const scene=layer(w,h),context=scene.getContext('2d',{willReadFrequently:true});
 context.drawImage(image,0,0);
 const original=context.getImageData(0,0,w,h).data;
 const gnome=await picture('/gnomo-run.png');
 const height=h*.22,width=height*gnome.width/gnome.height;
 const spot=depth&&Math.random()<.7&&hidingSpot(depth,width*SIZE/w,Math.round(SIZE*.22));
 if(spot){
  context.save();
  context.filter='brightness(.8) saturate(.8) blur(.5px)';
  context.drawImage(gnome,spot.x*w/SIZE-width/2,spot.base*h/SIZE-height,width,height);
  context.restore();
  context.drawImage(occluder(original,depth,w,h,spot.z),0,0);
 }
 else dropWrench(context,await picture('/gnomo-cagna.png'),w,h);
 if(found)context.drawImage(found.people,0,0);
 return scene.toDataURL('image/jpeg',.68);
}

window.hideGnome=data=>Promise.race([hide(data),new Promise(done=>setTimeout(done,8000))]).catch(()=>{});
