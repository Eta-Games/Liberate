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

function findTrunk(pixels,w,h){
 const light=(x,y)=>{const i=(y*w+x)*4;return pixels[i]*.3+pixels[i+1]*.6+pixels[i+2]*.1};
 const values=[];
 for(let y=Math.round(h*.45);y<h*.78;y+=3)for(let x=0;x<w;x+=3)values.push(light(x,y));
 const limit=values.sort((a,b)=>a-b)[values.length>>1]*.8;
 const runs=[];
 let start=-1;
 for(let x=0;x<=w;x++){
  let dark=0,total=0;
  if(x<w)for(let y=Math.round(h*.45);y<h*.78;y+=3){total++;if(light(x,y)<limit)dark++}
  const solid=x<w&&dark/total>.7;
  if(solid&&start<0)start=x;
  if(!solid&&start>=0){
   if(x-start>w*.015&&x-start<w*.25&&start>w*.05&&x<w*.95)runs.push({left:start,right:x-1});
   start=-1;
  }
 }
 runs.sort((a,b)=>(b.right-b.left)-(a.right-a.left));
 const trunk=runs[Math.floor(Math.random()*Math.min(2,runs.length))];
 return trunk&&{...trunk,limit,light};
}

function trunkLayer(original,w,h,{left,right,limit,light}){
 const mask=new ImageData(w,h),grow=Math.round(w*.02);
 for(let y=0;y<h;y++){
  let from=left,to=right;
  while(from>Math.max(0,left-grow)&&light(from-1,y)<limit)from--;
  while(to<Math.min(w-1,right+grow)&&light(to+1,y)<limit)to++;
  for(let x=from;x<=to;x++){const i=(y*w+x)*4;mask.data.set(original.subarray(i,i+3),i);mask.data[i+3]=255}
 }
 const front=layer(w,h);
 front.getContext('2d').putImageData(mask,0,0);
 return front;
}

async function hide(data){
 const image=await picture(data),w=image.width,h=image.height;
 const found=await findPeople(image).catch(()=>null);
 const scene=layer(w,h),context=scene.getContext('2d',{willReadFrequently:true});
 context.drawImage(image,0,0);
 const original=context.getImageData(0,0,w,h).data;
 const trunk=findTrunk(original,w,h);
 const wrench=Math.random()<.3;
 const thing=await picture(wrench?'/gnomo-cagna.png':'/gnomo-run.png');
 const height=h*(wrench?.09:.27),width=height*thing.width/thing.height;
 const side=Math.random()<.5?-1:1;
 const edge=trunk?(side>0?trunk.right:trunk.left):w*(side>0?.85:.15);
 context.save();
 context.filter='brightness(.8) saturate(.8) blur(.5px)';
 context.drawImage(thing,edge-width/2+side*width*(trunk?.08:0),h*.82-height,width,height);
 context.restore();
 if(trunk)context.drawImage(trunkLayer(original,w,h,trunk),0,0);
 if(found)context.drawImage(found.people,0,0);
 return scene.toDataURL('image/jpeg',.68);
}

window.hideGnome=data=>Promise.race([hide(data),new Promise(done=>setTimeout(done,8000))]).catch(()=>{});
