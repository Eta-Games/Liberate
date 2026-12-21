// Indizi e tratti delle entità: si bilancia tutto da qui.
export const signs=[
 {id:'nebbia',label:'Nebbia bianca in foto'},
 {id:'sagoma',label:'Sagoma e occhi in foto'},
 {id:'salto',label:'Sparisce e riappare altrove'},
 {id:'rumore',label:'Disturbo audio'},
 {id:'gps',label:'Interferenze GPS'},
 {id:'passi',label:'Passi brevi e continui'},
 {id:'veloce',label:'Si muove in fretta'},
 {id:'lontano',label:'Ti punta da lontano'},
 {id:'marcata',label:'Foto molto marcata'}
];
export const traits={
 'SUB-09':['sagoma','rumore','passi'],
 'VOX-0':['sagoma','rumore'],
 'NULL-7':['sagoma','gps','veloce'],
 'KETER-V':['sagoma','gps','veloce','lontano'],
 'ARCH-4':['sagoma','veloce','lontano','marcata'],
 'thisMen':['nebbia','salto','lontano']
};
// present/absent: id degli indizi confermati o esclusi dal Centralinista.
export function deduce(present,absent){
 return Object.entries(traits).map(([id,t])=>({id,matched:present.filter(s=>t.includes(s)).length,
  possible:present.every(s=>t.includes(s))&&!absent.some(s=>t.includes(s))}))
  .sort((a,b)=>b.possible-a.possible||b.matched-a.matched);
}
