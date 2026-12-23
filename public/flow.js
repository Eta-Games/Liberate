const box=document.createElement('div'),text=document.createElement('div'),close=document.createElement('button');
box.style.cssText='position:sticky;top:0;z-index:50;padding:12px 16px;background:#19171b;border-bottom:3px solid #9d262e;color:#eee;text-align:center;white-space:pre-line';
close.textContent='Chiudi briefing';
close.onclick=()=>window.liberateAction('NEXT_STAGE',{});
box.append(text,close);

const names={SEARCH:'Ricerca',EVENT:'Evento del mostro',BRIEFING:'Briefing'};

window.addEventListener('liberate:state',e=>{
 const {flow,me}=e.detail.state;
 if(!flow){box.remove();return}
 const central=me.role==='centralinista',last=flow.stage==='BRIEFING'&&flow.act===3;
 const time=flow.left==null?'prop '+flow.props.done+'/'+flow.props.total:Math.floor(flow.left/60)+':'+String(flow.left%60).padStart(2,'0');
 const lines=['Atto '+flow.act+' · '+(last?'Briefing finale':names[flow.stage])+' · '+time];
 if(flow.stage==='BRIEFING')lines.push(central?(last?'Votate ora l’entità.':'Se siete certi, votate subito.'):'Torna alla base.');
 if(flow.clues?.length)lines.push('Dati sul mostro: '+flow.clues.join(', '));
 text.textContent=lines.join('\n');
 close.hidden=!(central&&flow.stage==='BRIEFING'&&!last);
 const advance=document.querySelector('[data-game="ADVANCE"]');
 if(advance)advance.hidden=true;
 if(!box.isConnected)document.body.prepend(box);
});
