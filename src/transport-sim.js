import {execute} from './game.js';
// Deterministic transport simulation. Lost replies cause retries with the same key.
export function deliver(db,actor,commands,{dropEvery=3}={}){
 const results=[];let packets=0,lost=0;
 for(const command of commands){
  let acknowledged=false;
  for(let attempt=0;attempt<10&&!acknowledged;attempt++){
   packets++;
   if(dropEvery>1&&packets%dropEvery===0){lost++;continue}
   const result=execute(db,actor,command.key,command.type,command.payload||{});
   packets++;
   if(dropEvery>1&&packets%dropEvery===0){lost++;continue}
   results.push(result);acknowledged=true;
  }
  if(!acknowledged)throw new Error('retry budget exhausted');
 }
 return {results,packets,lost};
}
