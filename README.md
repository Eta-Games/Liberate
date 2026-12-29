# Liberate - La notte

Sopravvivi dalle 12 alle 6 nella casetta nel bosco. Apri `project.godot` con Godot 4.7+ e premi F5. La mappa è in `main.tscn`, modificabile nell’editor.

- WASD muovi, Shift corri, mouse guarda
- E davanti a una porta: ci si avvicina, la socchiude e punta la torcia; poi E per uscire o Q per tornare dentro. Al rientro la porta si chiude da sola
- E: usa telecamere (schermo sul tavolo); tienilo premuto al generatore per ricaricare
- F: torcia
- C: scatta una foto-prova
- TAB: taccuino delle entità, ovunque (A/D per sfogliare)
- E davanti alla bacheca sulla parete di fondo: ci si avvicina e compare il menu delle prove a destra (E o Esc chiude). Trascina indizi e foto, collega le schede dal pallino, clic sul filo per C’È / NON C’È / togli
- R: ricomincia a fine partita

I suoni si rigenerano con `python3 tools/gen_sfx.py`.

Il generatore è fuori, a destra in fondo. Suoni e texture in `assets/sfx` e `assets/gen` sono generati da script. Le texture PBR 2048×2048 si rigenerano con `python3 tools/gen_textures.py`.

## Online (Centralinista)

Il gioco funziona da solo oppure collegato al server del ramo `main`.

1. Sul ramo `main`: `npm install`, `npm start`, poi crea la lobby da `http://127.0.0.1:3000/login`.
2. Nella console web premi **Copia codice Godot**.
3. In Godot premi F1, incolla il codice e premi Invio.

Online sono condivisi tabellone (indizi, note, segnalazioni, foto, fili) e fine partita. Le foto scattate con C arrivano anche alla console web. Telecamere, porte, torcia, generatore e taccuino restano locali.

Chiamate: V apre il telefono (rubrica e PATCH-LINK), Y accetta, N rifiuta o chiude, M muta. Godot comanda la console web, che deve restare aperta sullo stesso PC perché microfono e voce passano da lì. Consenti il microfono al browser. Il codice dà accesso alla sessione: non condividerlo.
