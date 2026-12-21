// Nebbia bianca di thisMen, da sovrapporre a una foto SVG.
export const PHOTO_FOG_RANGE_M=35;
export function fog(w,h,rng=Math.random){
 const cx=w*(.3+rng()*.4),cy=h*(.35+rng()*.3);
 const puffs=Array.from({length:9},()=>`<ellipse cx="${Math.round(cx+(rng()-.5)*w*.3)}" cy="${Math.round(cy+(rng()-.5)*h*.45)}" rx="${Math.round(w*(.08+rng()*.12))}" ry="${Math.round(h*(.1+rng()*.16))}" fill="url(#puff)"/>`).join('');
 return `<defs><radialGradient id="puff"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>${puffs}`;
}
export function fogNear(db,player,now=Date.now()){
 if(!player.gps_at||now-player.gps_at>15000||!Number.isFinite(player.x))return false;
 const e=db.prepare("SELECT x,y FROM entities WHERE game_id=? AND id='thisMen'").get(player.game_id);
 return !!e&&Math.hypot(e.x-player.x,e.y-player.y)<=PHOTO_FOG_RANGE_M;
}
