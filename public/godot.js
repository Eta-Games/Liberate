const button=Object.assign(document.createElement('button'),{type:'button',textContent:'Copia codice Godot'});
button.onclick=async()=>{
 const code=location.origin+'#'+sessionStorage.getItem('liberateToken');
 try{await navigator.clipboard.writeText(code);button.textContent='Copiato: in Godot premi F1'}
 catch{prompt('Copia il codice e in Godot premi F1',code)}
};
document.querySelector('.side-bottom').prepend(button);
