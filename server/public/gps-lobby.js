const $=id=>document.getElementById(id);
let started=false;
window.liberateKicked=reason=>{
 alert(reason);
 sessionStorage.removeItem('liberateToken');
 sessionStorage.removeItem('liberateJoinedInvite');
 location.replace('/login');
};
$('lobbyGps').onclick=()=>$('gpsToggle').click();
document.addEventListener('visibilitychange',()=>{started=false});
window.addEventListener('liberate:state',e=>{
 const {game,me}=e.detail.state;
 if(game.phase==='LOBBY'&&!me.is_admin&&!started&&!document.hidden){
  started=true;
  if($('gpsToggle').textContent==='Condividi posizione')$('gpsToggle').click();
 }
 $('lobbyGps').textContent=$('gpsToggle').textContent;
 $('lobbyGpsStatus').textContent=$('gpsStatus').textContent;
});
