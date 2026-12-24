import fs from 'node:fs';
import {createHash} from 'node:crypto';

const MODELS={
 depth:{file:'midas-small.onnx',size:256,url:'https://github.com/isl-org/MiDaS/releases/download/v2_1/model-small.onnx',sha:'2d8c6cb8f415229daf1eb041024208e2608c9f98e17c81cc7c6ecb449c56fd58'},
 people:{file:'u2net-human.onnx',size:320,url:'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net_human_seg.onnx',sha:'01eb6a29a5c4d8edb30b56adad9bb3a2a0535338e480724a213e0acfd2d1c73c'}
};
const MEAN=[.485,.456,.406],STD=[.229,.224,.225];
let ort;

async function load({file,url,sha}){
 const path=new URL('../models/'+file,import.meta.url);
 if(!fs.existsSync(path)){
  console.log('Scarico il modello '+file+' (una volta sola)...');
  const bytes=Buffer.from(await(await fetch(url)).arrayBuffer());
  if(createHash('sha256').update(bytes).digest('hex')!==sha)throw Error('download non valido');
  fs.mkdirSync(new URL('.',path),{recursive:true});
  fs.writeFileSync(path,bytes);
 }
 const bytes=fs.readFileSync(path);
 if(process.platform==='win32'){
  try{return await ort.InferenceSession.create(bytes,{executionProviders:['dml'],enableMemPattern:false,executionMode:'sequential'})}catch{}
 }
 return ort.InferenceSession.create(bytes);
}

export async function initVision(){
 try{
  ort=(await import('onnxruntime-node')).default;
  for(const model of Object.values(MODELS))model.session=await load(model);
  console.log('Modelli per le foto pronti.');
 }catch(e){console.error('Modelli per le foto non disponibili: '+e.message)}
}

async function run(name,rgb){
 const {session,size}=MODELS[name];
 if(!session)return;
 const input=new Float32Array(3*size*size);
 for(let i=0;i<size*size;i++)for(let c=0;c<3;c++)input[c*size*size+i]=(rgb[i*3+c]/255-MEAN[c])/STD[c];
 const result=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',input,[1,3,size,size])});
 const values=result[session.outputNames[0]].data;
 let min=Infinity,max=-Infinity;
 for(const v of values){if(v<min)min=v;if(v>max)max=v}
 return Buffer.from(Uint8Array.from(values,v=>(v-min)/(max-min||1)*255));
}

export const sizeOf=name=>MODELS[name].size;
export const depthMap=rgb=>run('depth',rgb);
export const peopleMask=rgb=>run('people',rgb);
