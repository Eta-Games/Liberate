// Taccuino: le schede delle entità, per Centralinista e giocatori.
const el=(tag,props={})=>Object.assign(document.createElement(tag),props);
document.head.append(el('style',{textContent:`#notesBtn{position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:900}
#notes{width:min(440px,92vw);max-height:88vh;padding:26px 24px 24px 44px;border:0;border-radius:4px;color:#2b211c;font:16px/28px Georgia,serif;background:linear-gradient(90deg,transparent 30px,#c9575f88 30px 32px,transparent 32px),repeating-linear-gradient(#f1e6cf 0 27px,#c8b99a 27px 28px);box-shadow:0 20px 60px #000c}
#notes::backdrop{background:#000c}#notes h2{margin:0 0 14px;color:#2b211c;font:bold 26px/28px Georgia,serif}#notes img{display:block;width:80%;margin:0 auto 14px;padding:8px;background:#fff;box-shadow:2px 4px 12px #0006;transform:rotate(-2deg)}#notes p{margin:0 0 28px}`}));
const page=el('dialog',{id:'notes'});
const entries=[
 ['This Man','/thisman.png',[
  'È l’uomo che compare nei sogni. Persone che non si conoscono raccontano lo stesso volto.',
  'Non si può vedere fisicamente: nelle foto resta soltanto una nebbia bianca.',
  'Sparisce e riappare altrove, spesso dove non stai guardando. Non compare mai addosso: per raggiungerti deve camminare.',
  'Durante una chiamata può sussurrare «go to sleep». Se lo senti, è probabile che sia lui.',
  'Se la nebbia è vicina, non restare fermo.']],
 ['Ciochins, il samurai solitario','/ciochins.jpg',[
  'È molto veloce: per seminarlo bisogna muoversi di buon passo, o correre.',
  'Nelle foto si intravede lontano, mosso, mentre corre, con delle scie dietro di sé.',
  'Durante le chiamate si può sentire una spada che squarcia l’aria.']],
 ['Pacciani','/pacciani.jpg',[
  'È lento, ma quando punta qualcuno non lo molla per diversi minuti, anche da lontano.',
  'Nelle foto appare come un fumo denso, nero e bluastro.',
  'Se vi ha puntato, tornate alla base.']],
 ['Lo gnomo armato di cagna','/gnomo.jpg',[
  'È più veloce di Pacciani e più lento di Ciochins.',
  'Nelle foto le persone risultano più basse di quanto sono.']]];
for(const [name,src,texts] of entries)page.append(el('h2',{textContent:name}),el('img',{src,alt:name,onerror(){this.remove()}}),...texts.map(textContent=>el('p',{textContent})));
page.append(el('button',{textContent:'Chiudi',onclick:()=>page.close()}));
document.body.append(el('button',{id:'notesBtn',textContent:'📓 Taccuino',onclick:()=>{page.showModal();page.scrollTop=0}}),page);
