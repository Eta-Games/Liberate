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

function hidingSpot(context,w,h,alpha){
 const {data}=context.getImageData(0,0,w,h);
 const light=(x,y)=>{const i=(y*w+x)*4;return data[i]+data[i+1]+data[i+2]};
 let best={score:0,x:Math.round(w*(Math.random()<.5?.15:.85)),side:1};
 for(let x=Math.round(w*.06);x<w*.94;x+=3){
  let score=0,difference=0;
  for(let y=Math.round(h*.45);y<h*.8;y+=4){
   if(alpha&&alpha[(y*w+x)*4+3]>128)continue;
   const d=light(x+4,y)-light(x-4,y);
   score+=Math.abs(d);
   difference+=d;
  }
  score*=.7+Math.random()*.6;
  if(score>best.score)best={score,x,side:difference>0?1:-1};
 }
 return best;
}

async function hide(data){
 const image=await picture(data),w=image.width,h=image.height;
 const found=await findPeople(image).catch(()=>null);
 const scene=layer(w,h),context=scene.getContext('2d',{willReadFrequently:true});
 context.drawImage(image,0,0);
 const {x,side}=hidingSpot(context,w,h,found?.alpha);
 const wrench=Math.random()<.3;
 const thing=await picture(wrench?'/gnomo-cagna.png':'/gnomo-run.png');
 const height=h*(wrench?.09:.27),width=height*thing.width/thing.height;
 const left=wrench?x-width/2+side*width*.2:x-width/2+side*width*.12;
 context.save();
 context.beginPath();
 context.rect(side>0?x:0,0,side>0?w-x:x,h);
 context.clip();
 context.filter='brightness(.7) saturate(.8) blur(.6px)';
 context.drawImage(thing,left,h*.82-height,width,height);
 context.restore();
 if(found)context.drawImage(found.people,0,0);
 return scene.toDataURL('image/jpeg',.68);
}

window.hideGnome=data=>Promise.race([hide(data),new Promise(done=>setTimeout(done,8000))]).catch(()=>{});
