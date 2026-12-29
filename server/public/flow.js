import {groupControls} from './conference.js';
import {names} from './signs.js';

const $=id=>document.getElementById(id);
const make=(tag,props={})=>Object.assign(document.createElement(tag),props);
const act=(type,payload={})=>window.liberateAction(type,payload);
const box=make('div'),text=make('div'),buttons=make('div'),vote=make('div'),call=make('div'),settings=make('details');
box.style.cssText='position:sticky;top:0;z-index:50;max-height:80vh;overflow:auto;padding:12px 16px;background:#19171b;border-bottom:3px solid #9d262e;color:#eee;text-align:center';
text.style.whiteSpace='pre-line';

const base=make('button',{onclick:()=>act('BRIEFING',{mode:'base'})}),remote=make('button',{onclick:()=>act('BRIEFING',{mode:'remote'})});
const next=make('button',{onclick:()=>act('NEXT_STAGE')});
buttons.append(base,remote,next);

const entity=make('select'),suspect=make('select');
const confirmVote=make('button',{textContent:'Vota entità',onclick:()=>{
 if(entity.value&&confirm('Votare l’entità chiude la partita. Confermare?'))act('VOTE',{entity:entity.value});
}});
vote.append(entity,confirmVote);
const start=make('button',{textContent:'Avvia voto impostore',onclick:()=>act('START_BALLOT')});
const ballot=make('div'),cast=make('button',{textContent:'Vota',onclick:()=>{if(suspect.value)act('BALLOT',{target:suspect.value})}});
ballot.append(suspect,cast);
buttons.append(start);

const fields={act:'Minuti per atto',base:'Minuti briefing in sede',remote:'Minuti briefing a distanza',events:'Eventi per briefing',decide:'Secondi per decidere'};
const inputs={};
settings.append(make('summary',{textContent:'Tempi della partita'}));
for(const [key,label] of Object.entries(fields)){
 inputs[key]=make('input',{type:'number'});
 inputs[key].onchange=()=>act('FLOW_SETTINGS',{[key]:Number(inputs[key].value)});
 const row=make('label',{textContent:label+' '});
 row.append(inputs[key]);
 settings.append(row);
}
const times=document.getElementById('flowTimes');
box.append(text,buttons,vote,ballot,call);
if(times){times.append(settings);settings.open=true}else box.append(settings);

let choices='',seen=0,heard='';
function listen(flow){
 if(flow?.stage!=='BRIEFING'||flow.mode!=='remote'||!flow.given||!flow.look.sound)return;
 const key=flow.act+':'+flow.given;
 if(key===heard)return;
 heard=key;
 new Audio(flow.look.sound).play().catch(()=>{});
}
function scare(state){
 const {flow,me}=state;
 if(!flow?.scare||flow.scare.id===seen)return;
 seen=flow.scare.id;
 const mine=flow.scare.target===me.id||flow.scare.target==='*';
 const screen=make('div'),face=make('img',{src:flow.look.image}),words=make('b',{textContent:mine?'È QUI PER TE':'È QUI'});
 screen.style.cssText='position:fixed;inset:0;z-index:2000;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#ff2b4e;font:700 32px monospace';
 face.style.cssText='max-width:90vw;max-height:70vh';
 screen.append(face,words);
 document.body.append(screen);
 if(flow.look.sound)new Audio(flow.look.sound).play().catch(()=>{});
 navigator.vibrate?.([800,200,800,200,800]);
 setTimeout(()=>screen.remove(),mine?5000:2500);
}
function fill(state){
 const people=state.flow.ballot?.people||[],key=JSON.stringify([state.game.entity_catalog,people]);
 if(key===choices)return;
 choices=key;
 const picked=[entity.value,suspect.value];
 entity.replaceChildren(new Option('Entità sospettata',''),...state.game.entity_catalog.map(id=>new Option(names[id]||id,id)));
 suspect.replaceChildren(new Option('Chi è l’Impostore?',''),...people.map(p=>new Option(p.name,p.id)));
 entity.value=picked[0];suspect.value=people.some(p=>p.id===picked[1])?picked[1]:'';
}
function hideOld(hidden){
 for(const el of [document.querySelector('[data-game="ADVANCE"]'),document.querySelector('[data-game="VOTE"]'),$('entityVote'),document.querySelector('label[for="entityVote"]')])if(el)el.hidden=hidden;
}

window.addEventListener('liberate:state',e=>{
 const state=e.detail.state,{flow,me,flow_settings}=state;
 scare(state);
 listen(flow);
 const round=$('lobbyDuration')?.closest('label');
 if(round)round.hidden=true;
 hideOld(!!flow);
 groupControls(call,flow?.stage==='BRIEFING'&&flow.mode==='remote'&&!!me.alive&&!me.is_admin);
 settings.hidden=!flow_settings;
 for(const key in inputs)if(flow_settings&&document.activeElement!==inputs[key])inputs[key].value=flow_settings[key];
 if(!flow&&(times||!flow_settings)){box.remove();return}
 if(!box.isConnected)document.body.prepend(box);
 settings.hidden=!flow_settings;
 for(const key in inputs)if(flow_settings&&document.activeElement!==inputs[key])inputs[key].value=flow_settings[key];
 const central=me.role==='centralinista'&&!!flow;
 buttons.hidden=vote.hidden=!central;
 ballot.hidden=!flow?.ballot||!me.alive||!!me.is_admin;
 if(!flow){text.textContent='';return}
 const names={SEARCH:'Ricerca',CHOOSE:'Scelta del briefing',BRIEFING:flow.mode==='base'?'Briefing in sede':'Briefing a distanza',DECIDE:'Decisione'};
 const lines=['Atto '+flow.act+' · '+names[flow.stage]+' · '+Math.floor(flow.left/60)+':'+String(flow.left%60).padStart(2,'0')];
 if(flow.stage==='SEARCH')lines.push('Prop '+flow.props.done+'/'+flow.props.total);
 if(flow.stage==='BRIEFING'&&flow.mode==='base')lines.push('Tornate alla base.');
 if(flow.stage==='DECIDE')lines.push(flow.act===3?'Ultima possibilità: votate.':'Il Centralinista decide: votare o continuare.');
 if(flow.clues?.length)lines.push('Dati sul mostro: '+flow.clues.join(', '));
 const b=flow.ballot;
 if(b)lines.push('🗳 Voto impostore · '+b.voted+'/'+b.total+' · '+b.left+' s'+(b.mine?' · hai votato':''));
 text.textContent=lines.join('\n');
 fill(state);
 if(!central)return;
 buttons.hidden=vote.hidden=!!b;
 base.hidden=remote.hidden=flow.stage!=='CHOOSE';
 base.textContent='Briefing in sede ('+flow_settings.base+' min)';
 remote.textContent='A distanza ('+flow_settings.remote+' min)';
 next.hidden=!(flow.stage==='BRIEFING'||(flow.stage==='DECIDE'&&flow.act<3));
 next.textContent=flow.stage==='BRIEFING'?'Chiudi briefing':'Continua';
 vote.hidden=!['BRIEFING','DECIDE'].includes(flow.stage);
 start.hidden=!['BRIEFING','DECIDE'].includes(flow.stage)||flow.caught||flow.accused;
});
