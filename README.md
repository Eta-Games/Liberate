# Liberate - La notte

Sopravvivi dalle 12 alle 6 nella casetta nel bosco. Apri `project.godot` con Godot 4.7+ e premi F5. La mappa è in `main.tscn`, modificabile nell’editor.

- WASD muovi, Shift corri, mouse guarda
- E davanti a una porta: ci si avvicina, la socchiude e punta la torcia; poi E per uscire o Q per tornare dentro. Al rientro la porta si chiude da sola
- E: usa telecamere (schermo sul tavolo); tienilo premuto al generatore per ricaricare
- E alla scala sul fondo della baracca: sali sulla torre di osservazione (E per scendere)
- E davanti alla mappa sulla torre: ci si avvicina e la mappa resta sul pannello (non a schermo intero), con il menu a destra; giocatori, prop e mostro in tempo reale (E o Esc chiude)
- F: torcia
- C: scatta una foto-prova
- TAB: taccuino delle entità, ovunque (A/D per sfogliare)
- E davanti alla bacheca sulla parete di fondo: ci si avvicina e compare il menu delle prove a destra (E o Esc chiude). Trascina indizi e foto, collega le schede dal pallino, clic sul filo per C’È / NON C’È / togli
- R: ricomincia a fine partita

I suoni si rigenerano con `python3 tools/gen_sfx.py`.

Il generatore è fuori, a destra in fondo. Suoni e texture in `assets/sfx` e `assets/gen` sono generati da script. Le texture PBR 2048×2048 si rigenerano con `python3 tools/gen_textures.py`.

## Online (Centralinista)

Serve Node 22.13+; una volta sola: `cd server && npm install`. Non esiste una console web.

1. Avvia Tailscale. Il funnel (l’https che serve ai telefoni per microfono e GPS) lo accende il gioco con **Crea partita**.
2. In Godot (F5) sei nella pre-lobby (WASD + E): al terminale **Crea partita**, al tabellone le impostazioni, alla mappa la base.
3. Quando i telefoni sono nella lobby: **Avvia round**, poi conferma il Centralinista.

F2 apre lobby e comandi di partita. G apre la mappa in tempo reale dei giocatori (turchese: aggiornato; arancio: GPS fermo da oltre 20 s; rosso: offline; grigio: eliminato). Per chiamare si va al telefono sulla parete di fondo, a lato della bacheca, e si preme E (Y accetta, N chiude, M muta; E o Esc riaggancia). Il PATCH-LINK si compra al negozio (parete destra, 3 crediti): solo allora sulla parete sinistra compare il centralino, dove infili i due cavi nelle prese dei giocatori da collegare; staccandone uno chiudi. Il briefing ha una postazione sua (monitor sulla parete sinistra): a ricerca finita **Richiama tutti in sede** avvia quello locale e il registro mostra chi ha premuto **Richiedi check-in**; la videochiamata è ancora solo grafica. Gli altri articoli del negozio non sono ancora in vendita. Quando arriva una chiamata il telefono squilla. La voce passa dal gioco. Usa le cuffie: non c'è cancellazione dell'eco.
