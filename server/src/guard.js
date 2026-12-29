import {readFileSync} from 'node:fs';
export function guard(){
 process.on('uncaughtException',e=>{console.error(e);if(e.code==='EADDRINUSE')process.exit(1)});
 process.on('unhandledRejection',e=>console.error(e));
 const parent=Number(process.env.PARENT_PID);
 if(parent)setInterval(()=>{if(!alive(parent))close()},2000).unref();
}
function alive(pid){
 try{process.kill(pid,0);return true}catch(e){return e.code==='EPERM'}
}
function close(){
 try{const pid=Number(readFileSync(process.env.FUNNEL_PID_FILE,'utf8'));if(pid>0)process.kill(pid)}catch{}
 process.exit(0);
}
