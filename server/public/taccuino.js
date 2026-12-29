// Taccuino: le schede delle entità, per Centralinista e giocatori.
import {names,traits,signs} from './signs.js';
const el=(tag,props={},...children)=>{const node=Object.assign(document.createElement(tag),props);node.append(...children);return node};
document.head.append(el('style',{textContent:`#notesBtn{position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:900}
#notes{width:min(440px,92vw);max-height:88vh;padding:26px 24px 24px 44px;border:0;border-radius:4px;color:#2b211c;font:16px/28px Georgia,serif;background:linear-gradient(90deg,transparent 30px,#c9575f88 30px 32px,transparent 32px),repeating-linear-gradient(#f1e6cf 0 27px,#c8b99a 27px 28px);box-shadow:0 20px 60px #000c}
#notes::backdrop{background:#000c}#notes h2{margin:0 0 14px;color:#2b211c;font:bold 26px/28px Georgia,serif}#notes nav{position:sticky;bottom:-24px;display:flex;justify-content:center;align-items:center;gap:10px;padding:8px 0;background:#f1e6cf}#notes img{display:block;max-width:80%;max-height:30vh;margin:0 auto 14px;padding:8px;background:#fff;box-shadow:2px 4px 12px #0006;transform:rotate(-2deg)}#notes p{margin:0 0 28px}#notes h3{margin:0;color:#8a2b33;font:bold 18px/28px Georgia,serif}#notes ul{margin:0 0 28px;padding-left:20px}`}));
const page=el('dialog',{id:'notes'});
const catchRule='Preavviso 3 s · ti prende entro 2 m';
const entries=[
 {id:'thisMen',image:'/thisman.png',
  lore:'Compare nei sogni di persone che non si sono mai incontrate. Tutte disegnano lo stesso volto, e nessuna ricorda di averlo visto da sveglia.',
  traits:['Non si vede a occhio: in foto resta una nebbia bianca.','Sparisce e riappare altrove, mai addosso a qualcuno.','In chiamata sussurra «go to sleep».'],
  game:['Velocità 2,4 km/h','Insegue il più vicino, a qualsiasi distanza','Si teletrasporta se non ha nessuno entro 20 m',catchRule]},
 {id:'ciochins',image:'/ciochins.jpg',
  lore:'Un samurai rimasto senza padrone e senza nome da difendere. Cammina da solo da così tanto che ha dimenticato come ci si ferma.',
  traits:['Velocissimo.','In foto corre in lontananza, lasciando scie.','In chiamata si sente la spada squarciare l’aria.'],
  game:['Velocità 9 km/h','Ti nota entro 20 m','Se ti perde torna verso la base',catchRule]},
 {id:'pacciani',image:'/pacciani.jpg',
  lore:'Porta un sette sulla maschera e non ha mai spiegato cosa conta. Quando sceglie qualcuno, per lui il resto del mondo smette di esistere.',
  traits:['Lento ma ostinato.','In foto è un fumo denso, nero e bluastro.'],
  game:['Velocità 5 km/h','Ti punta entro 20 m','Ti insegue per 3 minuti, anche da lontano','Ti molla se rientri in base o ti salva l’angelo custode',catchRule]},
 {id:'gnomo',image:'/gnomo.jpg',
  lore:'Nessuno sa che faccia avesse, perché non ce l’ha più. Si trascina dietro la sua cagna rossa e aspetta dietro agli alberi, dove non guardate mai.',
  traits:['Passi brevi e continui.','In foto spunta da dietro un ostacolo, oppure lascia la sua cagna in mezzo al passo.'],
  game:['Velocità 7 km/h','Ti nota entro 20 m','Se ti perde torna verso la base',catchRule]}
];
const content=el('div'),label=el('span');
let current=0;
const list=items=>el('ul',{},...items);
function show(index){
 current=(index+entries.length)%entries.length;
 const e=entries[current];
 content.replaceChildren(
  el('h2',{textContent:names[e.id]}),
  el('img',{src:e.image,alt:names[e.id],onerror(){this.remove()}}),
  el('p',{textContent:e.lore}),
  el('h3',{textContent:'Tratti caratteristici'}),
  list(e.traits.map(textContent=>el('li',{textContent}))),
  el('h3',{textContent:'Indizi'}),
  list(traits[e.id].map(id=>el('li',{textContent:signs.find(q=>q.id===id).label}))),
  el('h3',{textContent:'Variabili di gioco'}),
  list(e.game.map(textContent=>el('li',{textContent}))));
 label.textContent=' '+(current+1)+' / '+entries.length+' ';
 page.scrollTop=0;
}
page.append(content,el('nav',{},
 el('button',{textContent:'◀',ariaLabel:'Pagina precedente',onclick:()=>show(current-1)}),
 label,
 el('button',{textContent:'▶',ariaLabel:'Pagina successiva',onclick:()=>show(current+1)}),
 el('button',{textContent:'Chiudi',onclick:()=>page.close()})));
show(0);
document.body.append(el('button',{id:'notesBtn',textContent:'📓 Taccuino',onclick:()=>{page.showModal();page.scrollTop=0}}),page);
