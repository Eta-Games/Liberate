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

function fillHoles(pixels,hole,w,h){
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(!hole[y*w+x])continue;
  let end=x;
  while(end<w&&hole[y*w+end])end++;
  const left=x>0?x-1:end,right=end<w?end:left;
  if(left<w)for(let i=x;i<end;i++){
   const jitter=Math.floor(Math.random()*12),from=(i-x)/(end-x)<Math.random()?Math.max(0,left-jitter):Math.min(w-1,right+jitter);
   const source=hole[y*w+from]?(from<i?left:right):from;
   for(let c=0;c<3;c++)pixels[(y*w+i)*4+c]=pixels[(y*w+source)*4+c];
  }
  x=end;
 }
}

async function shrink(data){
 const image=new Image();
 image.src=data;
 await image.decode();
 const w=image.width,h=image.height,segmentation=await load();
 const mask=await new Promise((done,fail)=>{
  segmentation.onResults(r=>done(r.segmentationMask));
  segmentation.send({image}).catch(fail);
 });
 const soft=layer(w,h).getContext('2d',{willReadFrequently:true});
 soft.drawImage(mask,0,0,w,h);
 const alpha=soft.getImageData(0,0,w,h).data,person=new Uint8Array(w*h);
 let top=h,bottom=0,count=0;
 for(let i=0;i<w*h;i++)if(alpha[i*4]>128){
  person[i]=1;count++;
  const y=i/w|0;
  if(y<top)top=y;
  if(y>bottom)bottom=y;
 }
 if(count<w*h*.01)return;
 const grow=Math.ceil(w*.015),hole=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(person[y*w+x])
  for(let dy=-grow;dy<=grow;dy++)if(y+dy>=0&&y+dy<h)hole.fill(1,(y+dy)*w+Math.max(0,x-grow),(y+dy)*w+Math.min(w,x+grow+1));
 const scene=layer(w,h),context=scene.getContext('2d',{willReadFrequently:true});
 context.drawImage(image,0,0);
 const cut=layer(w,h),cutContext=cut.getContext('2d');
 const people=context.getImageData(0,0,w,h);
 for(let i=0;i<w*h;i++)people.data[i*4+3]=alpha[i*4];
 cutContext.putImageData(people,0,0);
 const background=context.getImageData(0,0,w,h);
 fillHoles(background.data,hole,w,h);
 context.putImageData(background,0,0);
 const height=bottom-top+1,short=Math.round(height*.65);
 context.drawImage(cut,0,top,w,height,0,bottom+1-short,w,short);
 return scene.toDataURL('image/jpeg',.68);
}

window.shrinkPeople=data=>Promise.race([shrink(data),new Promise(done=>setTimeout(done,8000))]).catch(()=>{});
