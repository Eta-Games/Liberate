// Catalogo ed effetti dei power-up. Prezzi e durate si regolano qui.
import {randomUUID} from 'node:crypto';
import {isStage,addTime,flowOf} from './flow.js';
import {isImpostor} from './game.js';
export const KILL_COOLDOWN_MS=20000;
export const CATALOG={
 explorer:{SENSE:[4,'Vedi il mostro per 15 s'],HALF:[4,'In quale metà è l’Impostore'],TIME:[3,'+1 minuto per i prop (a tutti)'],FREEZE:[10,'Blocca l’Entità per 20 s'],ANGEL:[14,'Angelo custode: respinge una uccisione']},
 impostor:{NOCOOL:[2,'Azzera l’attesa della kill'],LISTEN:[3,'Ascolta di nascosto la chiamata in corso'],STATE:[1,'Stato dell’Entità'],FAKE:[2,'Inserisci una prova falsa']},
 centralinista:{BROADCAST:[2,'Messaggio a tutti'],PHOTO:[3,'Richiedi una foto: la prima mostra l’indizio'],'PATCH-LINK':[3,'Collega due giocatori']}
};
const fail=m=>{throw Error(m)};
export function initPowerups(db){db.exec(`CREATE TABLE IF NOT EXISTS powerfx(game_id TEXT NOT NULL, player TEXT NOT NULL, kind TEXT NOT NULL, until INTEGER NOT NULL, PRIMARY KEY(game_id,player,kind));
 CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY, game_id TEXT NOT NULL, player TEXT NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL);`)}
export const notify=(db,g,player,text,now)=>db.prepare('INSERT INTO notices(game_id,player,text,created) VALUES(?,?,?,?)').run(g,player,text,now);
export const active=(db,g,player,kind,now)=>!!db.prepare('SELECT 1 FROM powerfx WHERE game_id=? AND player=? AND kind=? AND until>?').get(g,player,kind,now);
export const setFx=(db,g,player,kind,until)=>db.prepare('INSERT OR REPLACE INTO powerfx VALUES(?,?,?,?)').run(g,player,kind,until);
const clearFx=(db,g,player,kind)=>db.prepare('DELETE FROM powerfx WHERE game_id=? AND player=? AND kind=?').run(g,player,kind).changes;
// Consuma l'angelo custode, se c'è.
export function shield(db,g,player,now){if(!clearFx(db,g,player,'ANGEL'))return false;notify(db,g,player,'👼 L’angelo custode ti ha salvato da un tentativo di uccisione.',now);return true}
export const takePhotoRequest=(db,g)=>!!clearFx(db,g,'*','PHOTO');
// L'Impostore compra sempre; il Centralinista solo durante un briefing, per sé e per i giocatori sul campo.
export const isBriefing=(db,g,inCall)=>inCall||isStage(db,g,'BRIEFING')||!db.prepare('SELECT 1 FROM players WHERE game_id=? AND alive=1 AND is_admin=0 AND inside_base=0').get(g);
export function buy(db,p,s,item,inCall,target,now){
 if(!p.alive||p.role==='explorer')fail('I power-up per gli esploratori li compra il Centralinista.');
 const central=p.role==='centralinista',hidden=central&&isImpostor(db,p.id)?CATALOG.impostor[item]:undefined,own=CATALOG[p.role]?.[item]||hidden,gift=central&&CATALOG.explorer[item],entry=own||gift;
 if(!entry)fail('Acquisto non disponibile.');
 if(central&&!hidden&&!isBriefing(db,s.id,inCall))fail('Puoi comprare solo durante un briefing: in chiamata o con tutti alla base.');
 let owner=p.id;
 if(gift){owner=db.prepare("SELECT id FROM players WHERE game_id=? AND id=? AND alive=1 AND is_admin=0 AND role<>'centralinista'").get(s.id,String(target))?.id||fail('Scegli a chi dare il power-up.')}
 const pot=p.role==='impostor'||hidden?'shadow_wallet':'wallet';if(s[pot]<entry[0])fail('Crediti insufficienti.');
 db.prepare(`UPDATE games SET ${pot}=${pot}-? WHERE id=?`).run(entry[0],s.id);
 db.prepare('INSERT INTO inventory VALUES(?,?,?,1) ON CONFLICT(game_id,player_id,item) DO UPDATE SET quantity=quantity+1').run(s.id,owner,item);
 if(gift)notify(db,s.id,owner,'🎁 Hai ricevuto: '+entry[1],now);
}
// L'Impostore può usare anche quelli da esploratore ricevuti, per non farsi scoprire.
const usable=(role,item,imp)=>!!(CATALOG[role]?.[item]||(imp&&CATALOG.impostor[item])||(role==='impostor'&&CATALOG.explorer[item]));
export function shop(db,p,s){
 const owned=id=>db.prepare('SELECT quantity q FROM inventory WHERE game_id=? AND player_id=? AND item=?').get(s.id,p.id,id)?.q||0;
 const list=(role,extra)=>Object.entries(CATALOG[role]).map(([id,[cost,label]])=>({id,cost,label,owned:owned(id),...extra}));
 if(p.role==='centralinista')return {...(isImpostor(db,p.id)?{shadow:{credits:s.shadow_wallet,items:list('impostor',{canBuy:true,canUse:true})}}:{}),credits:s.wallet,items:[...list(p.role,{canBuy:true,canUse:true}),...list('explorer',{canBuy:true,gift:true})],
  recipients:db.prepare("SELECT id,name FROM players WHERE game_id=? AND alive=1 AND is_admin=0 AND role<>'centralinista'").all(s.id)};
 if(p.role==='impostor')return {credits:s.shadow_wallet,items:[...list(p.role,{canBuy:true,canUse:true}),...list('explorer',{canUse:true}).filter(i=>i.owned)]};
 return {items:list('explorer',{canUse:true}).filter(i=>i.owned)};
}
export function use(db,p,s,payload,now){
 const g=s.id,item=payload.item;if(!p.alive||s.phase==='LOBBY'||!usable(p.role,item,isImpostor(db,p.id))||item==='PATCH-LINK')fail('Power-up non utilizzabile.');
 if(!db.prepare('UPDATE inventory SET quantity=quantity-1 WHERE game_id=? AND player_id=? AND item=? AND quantity>0').run(g,p.id,item).changes)fail('Non hai questo power-up.');
 const say=(to,text)=>notify(db,g,to,text,now),text=String(payload.text||'').trim().slice(0,200);
 if(item==='SENSE')setFx(db,g,p.id,'SENSE',now+15000);
 if(item==='ANGEL')setFx(db,g,p.id,'ANGEL',Number.MAX_SAFE_INTEGER);
 if(item==='NOCOOL')clearFx(db,g,p.id,'COOLDOWN');
 if(item==='TIME'){if(!addTime(db,g,60000)){if(flowOf(db,g))fail('Si usa solo durante la ricerca.');if(!s.round_minutes)fail('Questa partita non ha un limite di tempo.');db.prepare('UPDATE games SET round_minutes=round_minutes+1 WHERE id=?').run(g)}say('*','⏱ È stato aggiunto 1 minuto al tempo.')}
 if(item==='FREEZE'){db.prepare('UPDATE entities SET next_tick=?,next_tp=MAX(next_tp,?) WHERE game_id=?').run(now+20000,now+20000,g);db.prepare('DELETE FROM warnings WHERE game_id=?').run(g);setFx(db,g,'*','FROZEN',now+20000)}
 if(item==='HALF'){
  let i=db.prepare("SELECT role,x,y,gps_at FROM players WHERE game_id=? AND impostor=1 AND alive=1 AND is_admin=0").get(g);
  // Da Centralinista non ha GPS: risposta a caso, altrimenti l'errore lo smaschererebbe.
  if(i?.role==='centralinista')i={x:s.base_x+Math.random()-.5,y:s.base_y+Math.random()-.5,gps_at:now};
  if(!i?.gps_at||now-i.gps_at>30000)fail('Nessun segnale dell’Impostore, riprova.');
  // Taglio lungo un diametro dell'area, a caso Nord/Sud oppure Est/Ovest.
  const half=Math.random()<.5?(i.x>=s.base_x?'EST':'OVEST'):(i.y>=s.base_y?'NORD':'SUD');say(p.id,'🧭 L’Impostore si trova nella metà '+half+' dell’area.');
 }
 if(item==='STATE'){
  const e=db.prepare('SELECT x,y FROM entities WHERE game_id=?').get(g),chase=e&&db.prepare('SELECT x,y FROM players WHERE game_id=? AND alive=1 AND is_admin=0 AND inside_base=0 AND gps_at>?').all(g,now-15000).some(q=>Math.hypot(q.x-e.x,q.y-e.y)<=20);
  say(p.id,'👁 Entità: '+(active(db,g,'*','FROZEN',now)?'bloccata':chase?'a caccia di qualcuno':'in viaggio, nessuno nel raggio'));
 }
 if(item==='FAKE'){
  if(!text)fail('Scrivi la prova falsa.');
  const author=db.prepare("SELECT id FROM players WHERE game_id=? AND role='explorer' AND alive=1 AND is_admin=0 ORDER BY random()").get(g)?.id||p.id;
  db.prepare('INSERT INTO evidence(id,game_id,author,title,description,category,created) VALUES(?,?,?,?,?,?,?)').run(randomUUID(),g,author,text.slice(0,80),text,'Osservazione',now);
 }
 if(item==='BROADCAST'){if(!text)fail('Scrivi il messaggio.');say('*','📢 Centralinista: '+text)}
 if(item==='PHOTO'){setFx(db,g,'*','PHOTO',now+300000);say('*','📸 Il Centralinista richiede una foto: inviatela ora.')}
}
