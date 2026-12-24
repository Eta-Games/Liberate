import fs from 'node:fs';
import {createHash} from 'node:crypto';

const URL_MODEL='https://github.com/isl-org/MiDaS/releases/download/v2_1/model-small.onnx';
const SHA='2d8c6cb8f415229daf1eb041024208e2608c9f98e17c81cc7c6ecb449c56fd58';
const FILE=new URL('../models/midas-small.onnx',import.meta.url);
const SIZE=256,MEAN=[.485,.456,.406],STD=[.229,.224,.225];
let ort,session;

export async function initDepth(){
 try{
  ort=(await import('onnxruntime-node')).default;
  if(!fs.existsSync(FILE)){
   console.log('Scarico il modello di profondità (64 MB, una volta sola)...');
   const response=await fetch(URL_MODEL);
   const bytes=Buffer.from(await response.arrayBuffer());
   if(createHash('sha256').update(bytes).digest('hex')!==SHA)throw Error('download non valido');
   fs.mkdirSync(new URL('.',FILE),{recursive:true});
   fs.writeFileSync(FILE,bytes);
  }
  session=await ort.InferenceSession.create(fs.readFileSync(FILE));
  console.log('Modello di profondità pronto.');
 }catch(e){console.error('Profondità non disponibile: '+e.message)}
}

export async function depthMap(rgba){
 if(!session||rgba.length!==SIZE*SIZE*4)return;
 const input=new Float32Array(3*SIZE*SIZE);
 for(let i=0;i<SIZE*SIZE;i++)for(let c=0;c<3;c++)input[c*SIZE*SIZE+i]=(rgba[i*4+c]/255-MEAN[c])/STD[c];
 const result=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',input,[1,3,SIZE,SIZE])});
 const values=result[session.outputNames[0]].data;
 let min=Infinity,max=-Infinity;
 for(const v of values){if(v<min)min=v;if(v>max)max=v}
 return Buffer.from(Uint8Array.from(values,v=>(v-min)/(max-min||1)*255));
}
