// Teletrasporto di thisMen: compare di solito vicino a un giocatore, mai dentro il raggio di terrore di nessuno.
export const NEAR_CHANCE=.75, TERROR_MARGIN_M=3, NEAR_BAND_M=20, BASE_CLEAR_M=20;
export const teleportDelay=(rng=Math.random)=>30000+Math.floor(rng()*30000);
export function teleportPoint({players,terror,radius,cx=0,cy=0,rng=Math.random}){
 const min=terror+TERROR_MARGIN_M;
 const valid=q=>{const fromBase=Math.hypot(q.x-cx,q.y-cy);return fromBase<=radius&&fromBase>=Math.min(BASE_CLEAR_M,radius/2)&&players.every(p=>Math.hypot(q.x-p.x,q.y-p.y)>=min)};
 const near=players.length&&rng()<NEAR_CHANCE;
 for(let i=0;i<120;i++){
  const a=rng()*2*Math.PI;
  let q;
  if(near&&i<60){const t=players[Math.floor(rng()*players.length)],r=min+rng()*NEAR_BAND_M;q={x:t.x+Math.cos(a)*r,y:t.y+Math.sin(a)*r}}
  else{const r=Math.sqrt(rng())*radius;q={x:cx+Math.cos(a)*r,y:cy+Math.sin(a)*r}}
  if(valid(q))return q;
 }
 return null; // nessun punto lecito (area troppo piccola): resta dov'è
}
