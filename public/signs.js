// Indizi e tratti delle entità: si bilancia tutto da qui.
export const signs=[
 {id:'nebbia',label:'Nebbia bianca in foto'},
 {id:'sagoma',label:'Sagoma e occhi in foto'},
 {id:'salto',label:'Sparisce e riappare altrove'},
 {id:'voce',label:'Voce «go to sleep» in chiamata'},
 {id:'rumore',label:'Disturbo audio'},
 {id:'gps',label:'Interferenze GPS'},
 {id:'passi',label:'Passi brevi e continui'},
 {id:'veloce',label:'Si muove in fretta'},
 {id:'lontano',label:'Ti punta da lontano'},
 {id:'marcata',label:'Foto molto marcata'},
 {id:'corsa',label:'Figura che corre in foto'},
 {id:'scia',label:'Scie di movimento in foto'},
 {id:'fumo',label:'Fumo nero e bluastro in foto'},
 {id:'tenace',label:'Non smette di inseguire'},
 {id:'bassi',label:'Figura bassa nascosta in foto'},
 {id:'spada',label:'Fendente di spada in chiamata'}
];
export const names={thisMen:'This Man',ciochins:'Ciochins, il samurai solitario',pacciani:'Pacciani',gnomo:'Lo gnomo armato di cagna'};
export const traits={
 'thisMen':['nebbia','salto','lontano','voce'],
 'ciochins':['corsa','scia','veloce','spada'],
 'pacciani':['fumo','tenace','lontano','passi'],
 'gnomo':['bassi','passi','veloce']
};
// present/absent: id degli indizi confermati o esclusi dal Centralinista.
export function deduce(present,absent){
 return Object.entries(traits).map(([id,t])=>({id,matched:present.filter(s=>t.includes(s)).length,
  possible:present.every(s=>t.includes(s))&&!absent.some(s=>t.includes(s))}))
  .sort((a,b)=>b.possible-a.possible||b.matched-a.matched);
}
