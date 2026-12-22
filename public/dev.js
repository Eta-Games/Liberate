// Strumenti di sviluppo nella lobby del PC host.
const $=id=>document.getElementById(id);
$('devStart').onclick=()=>{
 if(!confirm('Avvio forzato di prova: continuare?'))return;
 window.liberateAction('FORCE_START',{entity:$('devEntity').value,second:$('devSecond').value,safe:$('devSafe').checked});
};
