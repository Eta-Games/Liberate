export const STALK_MS=180000;

export const initStalk=db=>db.exec('CREATE TABLE IF NOT EXISTS stalk(game_id TEXT PRIMARY KEY, player TEXT NOT NULL, until INTEGER NOT NULL)');
export const dropStalk=(db,g)=>db.prepare('DELETE FROM stalk WHERE game_id=?').run(g);

export function stalked(db,g,exposed,dist,aggro,now){
 const lock=db.prepare('SELECT * FROM stalk WHERE game_id=?').get(g);
 if(lock&&lock.until>now){
  const p=db.prepare('SELECT alive,inside_base FROM players WHERE id=?').get(lock.player);
  if(p?.alive&&!p.inside_base)return exposed.find(t=>t.id===lock.player);
 }
 dropStalk(db,g);
 const next=exposed.filter(t=>dist(t)<=aggro).sort((a,b)=>dist(a)-dist(b))[0];
 if(next)db.prepare('INSERT INTO stalk VALUES(?,?,?)').run(g,next.id,now+STALK_MS);
 return next;
}

export function smoke(w,h,rng=Math.random){
 const cx=w*(.3+rng()*.4),cy=h*(.45+rng()*.2),seed=Math.floor(rng()*999);
 const puffs=Array.from({length:16},(_,i)=>`<ellipse cx="${Math.round(cx+(rng()-.5)*w*.28)}" cy="${Math.round(cy+(rng()-.5)*h*.55)}" rx="${Math.round(w*(.07+rng()*.1))}" ry="${Math.round(h*(.08+rng()*.13))}" fill="url(#smoke${i%3?'Dark':'Blue'})"/>`).join('');
 const color=(id,c)=>`<radialGradient id="smoke${id}"><stop offset="0" stop-color="${c}" stop-opacity=".96"/><stop offset=".6" stop-color="${c}" stop-opacity=".75"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
 return `<defs>${color('Dark','#05060b')}${color('Blue','#1c2d5e')}<filter id="swirl" x="-40%" y="-40%" width="180%" height="180%"><feTurbulence type="fractalNoise" baseFrequency=".018" numOctaves="3" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="${Math.round(w*.11)}" xChannelSelector="R" yChannelSelector="G"/></filter></defs><g filter="url(#swirl)">${puffs}</g>`;
}
