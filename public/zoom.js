const $=id=>document.getElementById(id);
const dialog=$('zoom'),stage=$('zoomStage'),img=$('zoomImage'),points=new Map();
let scale=1,x=0,y=0;
const paint=()=>{img.style.transform=`translate(${x}px,${y}px) scale(${scale})`};
function zoom(factor,cx=0,cy=0){
 const next=factor?Math.max(1,Math.min(8,scale*factor)):1,k=next/scale;
 x=next===1?0:cx-(cx-x)*k;y=next===1?0:cy-(cy-y)*k;scale=next;paint();
}
const from=e=>{const r=stage.getBoundingClientRect();return [e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2]};
window.liberateZoom=src=>{if(!src)return;img.src=src;zoom(0);dialog.showModal()};
for(const b of dialog.querySelectorAll('[data-zoom]'))b.onclick=()=>zoom(Number(b.dataset.zoom));
$('zoomClose').onclick=()=>dialog.close();
stage.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY>0?.8:1.25,...from(e))},{passive:false});
stage.ondblclick=e=>zoom(scale>1?0:3,...from(e));
stage.onpointerdown=e=>{stage.setPointerCapture(e.pointerId);points.set(e.pointerId,from(e))};
stage.onpointermove=e=>{
 const old=points.get(e.pointerId);if(!old)return;
 const now=from(e),other=[...points].find(([id])=>id!==e.pointerId)?.[1];
 points.set(e.pointerId,now);
 if(other){const gap=p=>Math.hypot(p[0]-other[0],p[1]-other[1]);if(gap(old))zoom(gap(now)/gap(old),(now[0]+other[0])/2,(now[1]+other[1])/2)}
 else if(scale>1){x+=now[0]-old[0];y+=now[1]-old[1];paint()}
};
stage.onpointerup=stage.onpointercancel=e=>points.delete(e.pointerId);
