# Liberate

Tre pagine web e un progetto Android Studio separato.

## Avvio web

```powershell
npm install
npm test
npm start
```

- http://127.0.0.1:3000/login — accesso tramite token.
- http://127.0.0.1:3000/central — console del Centralinista.
- http://127.0.0.1:3000/player — area giocatore responsive.

Apri `/login` dal PC e scegli **Crea lobby come host PC**: non serve inserire un nome e il PC non partecipa al sorteggio dei ruoli. Dalla panoramica copia il link d’invito. I giocatori aprono il link sui telefoni e scelgono ciascuno il proprio nome. All’avvio i ruoli Centralinista, Impostore ed Esploratore vengono assegnati solo ai telefoni collegati; il PC resta la postazione di gestione e del Centralinista.

In rete locale la console propone gli indirizzi IPv4 disponibili. Seleziona quello della rete Wi-Fi prima di copiare il link. Per un server pubblico imposta `PUBLIC_BASE_URL` all'origine HTTPS raggiungibile dai giocatori. Chiunque possieda il link può entrare nella lobby, quindi condividilo solo con i partecipanti. Il link non concede accesso da Centralinista.

Il primo avvio crea anche una sessione demo in `demo-credentials.json`, utile per prove manuali.

## Android

Apri [android-player](android-player/README.md) in Android Studio. Il progetto contiene accesso e controlli partita Kotlin con un pannello WebView per segnali e chiamate.

## Console operativa

La console del Centralinista include pagine separate per telecamere, tabellone prove, radar e comunicazioni. Le telecamere sono per ora offline e mostrano statica. Il tabellone permette di aggiungere note, fissare segnalazioni dei giocatori e spostare le prove. Gli eventi delle entità possono essere aggiunti al tabellone dalla lista delle attività.

Il radar è una mappa schematica interattiva con base, prop, entità e posizioni condivise. Il Centralinista imposta il riferimento GPS dalla pagina Radar. Ogni giocatore può attivare e interrompere la condivisione dalla propria pagina. Per GPS e microfono sui telefoni serve un'origine HTTPS con i relativi permessi. La condivisione web si interrompe quando la pagina passa in secondo piano.

All'accesso ciascuno sceglie il proprio nome. Il Centralinista può chiamare un giocatore dal radar o dalla rubrica. Su schermo piccolo la chiamata occupa tutta la pagina e offre accettazione, rifiuto e silenziamento. La connessione WebSocket tenta di ripristinarsi dopo interruzioni brevi e WebRTC tenta il recupero del collegamento voce.

## Area di gioco: token, prop e mostri

Nella pagina Radar il Centralinista imposta prima il riferimento GPS (la base), poi sceglie **raggio**, numero di **token** e di **prop** e preme *Spargi token, prop e mostri*. Il backend (azione `SCATTER`) genera punti casuali dentro il cerchio centrato sulla base:

- token e prop: almeno qualche metro dalla base e distanziati tra loro;
- mostri: nella fascia esterna (dal 40% del raggio in poi), con 10 secondi di tregua prima del primo movimento;
- ogni nuovo spargimento sostituisce quello precedente e azzera token raccolti e avvisi.

Il giocatore raccoglie un token camminandoci sopra: ogni aggiornamento GPS entro 6 m lo raccoglie, a meno che la precisione dichiarata sia peggiore di 25 m. Il Centralinista vede tutto sul radar (cerchio tratteggiato = raggio); il giocatore vede solo i progressi e i token entro 40 m. Il Centralinista non raccoglie token.

### Base in prelobby e host

Il PC imposta la base solo se la sua precisione è di 25 m o migliore; altrimenti la imposta il primo telefono con GPS affidabile. In prelobby i telefoni prevalgono sul PC: vale il gruppo più numeroso (entro 50 m) e, se è in maggioranza, i telefoni fuori dal gruppo vengono espulsi. L’host serve solo per le impostazioni. All’avvio viene estratto un Centralinista e il PC chiede se cambiarlo; poi il PC diventa la sua postazione, con il suo utente. Il ruolo si può passare a un giocatore alla base (durante un briefing): il PC passa al nuovo Centralinista e il vecchio torna sul proprio telefono. Se il Centralinista viene eliminato, la partita è persa.

### Correzione automatica della base

Il GPS di un PC è spesso impreciso, quello di un telefono molto meno. Se la base è stata impostata con la posizione del PC, durante l'Atto 1 viene corretta dai telefoni **verificati**: giocatori con check-in approvato dal Centralinista che condividono il GPS con precisione dichiarata di 25 m o migliore. Se ce n'è più di uno devono concordare entro 30 m, altrimenti la base non si muove; la posizione risultante è la media pesata sulla precisione. Sotto i 15 m di differenza non succede nulla, per evitare oscillazioni. Token, prop e mostri si spostano insieme alla base. La correzione si ferma con l'Atto 2, si disattiva dalla casella nel pannello Riferimento GPS e non si attiva se la base è stata fissata a mano (coordinate o clic sulla mappa), a meno di riattivarla.

Il radar ha uno sfondo **satellitare** (pulsante *Satellite* per attivarlo o spegnerlo): la zona di gioco è il cerchio giallo, fuori dal quale la mappa è oscurata. Anche la pagina del giocatore mostra una mini-mappa satellitare con la zona, la base, la propria posizione e i token vicini. Le immagini sono tile Esri World Imagery, caricate direttamente dal browser (serve connessione e vale l'attribuzione mostrata in mappa); per un uso intensivo conviene passare a un provider con chiave API cambiando `TILE_URL` in `public/satmap.js`.

## Comunicazioni

Il Centralinista può inviare segnali e chiamare un giocatore connesso. L'altra persona accetta la chiamata e autorizza il microfono. WebRTC usa TURN se configurato tramite ICE_SERVERS_JSON. Per accesso remoto servono HTTPS e WSS tramite reverse proxy. Il backend ascolta su `0.0.0.0` per accettare connessioni dalla rete locale; usa il firewall del PC per limitare l’accesso.

```powershell
$env:ICE_SERVERS_JSON='[{"urls":"turns:turn.example.org:5349","username":"utente","credential":"credenziale"}]'
```

Usare credenziali TURN temporanee in produzione. Le chiamate su reti mobili richiedono una configurazione di rete funzionante.

## Giocare da reti diverse (dati mobili)

Il PC host sta sulla rete di casa e i giocatori sui dati mobili. Servono due cose separate:

1. **Comandi e stato (TCP, WebSocket):** un tunnel HTTPS verso il PC. Con Tailscale Funnel basta
   `npm start` e, in un altro terminale, `npm run funnel`. I giocatori aprono l'indirizzo `https://...ts.net` che il comando stampa.
   HTTPS serve anche perché browser e WebView permettono il microfono solo su origini sicure. Il client passa da solo a `wss://`.
2. **Voce (UDP, WebRTC):** non passa dal tunnel. Va diretta tra i telefoni oppure via TURN. Con le chiavi TURN di Cloudflare
   (Dashboard > Realtime > TURN, il piano gratuito include 1.000 GB al mese) il server crea credenziali a tempo da solo:

```powershell
$env:TURN_KEY_ID='...'
$env:TURN_KEY_API_TOKEN='...'
$env:TURN_TTL='14400'   # opzionale, secondi
npm start
```

Le credenziali vengono create in background all'avvio e rinnovate a metà TTL. Il server le invia ai client una sola volta
(e a ogni rinnovo), non a ogni aggiornamento di stato. Se Cloudflare non risponde, restano quelle precedenti oppure STUN.
Senza chiavi vale `ICE_SERVERS_JSON`, e in mancanza anche di quella solo STUN. La chiave TURN è un segreto: non va nel repository né nei log.

Il server controlla periodicamente i telefoni tramite heartbeat WebSocket. Dopo una disconnessione concede fino a 25 secondi per riconnettersi prima di terminare la chiamata.

## Round, foto e sabotaggi

La lobby richiede almeno tre telefoni online. Il PC è la postazione amministrativa e non entra nel sorteggio; all’avvio il server assegna un Centralinista, un Impostore e gli altri ruoli ai telefoni. La partita parte con tutti alla base e una sola Entità scelta dal catalogo. Il Centralinista conferma i rientri, può cedere il ruolo a un giocatore vivo alla base e vota l’Entità nell’Atto III o durante Last Man Standing. Il server chiude il round allo scadere del timer finale.

La dashboard mostra tre grafici core: rumore/interferenze, delta GPS e stabilità del WebSocket. Le foto-prova ricevute vengono conservate in formato SVG con filtro analogico applicato sul server. Il worker crea anche immagini leak sintetiche anonime durante gli Atti I e II; `GHOST-FRAME` ne altera l’aspetto. `NOISE-BLEED`, `DROP-CALL`, `DELAY` e `BREACH-NUDGE` applicano rispettivamente rumore alla telemetria, interruzione della chiamata, ritardo alle notifiche briefing e anticipo del prossimo tick dell’Entità.

La scansione BLE e la pubblicità dei token degli altri telefoni richiedono un’app nativa con autorizzazioni Bluetooth. La pagina web attuale non implementa queste due operazioni, quindi le eliminazioni BLE non sono pronte per una partita reale. Le chiamate supportano il collegamento uno-a-uno tra Centralinista e giocatore; non è implementato un SFU audio né il patch tra due giocatori.

## Flusso di gioco

Per ognuno dei tre atti: ricerca dei prop (10 minuti, o finché sono tutti raccolti) → il Centralinista sceglie il briefing, in sede (5 minuti) o a distanza con chiamata di gruppo (3 minuti) → decisione: votare o continuare. Gli eventi del mostro avvengono durante il briefing, soprattutto all’inizio. Tutti i tempi si cambiano da «Tempi della partita».

Se il tempo di ricerca scade: con almeno metà dei prop il mostro si mostra al giocatore più vicino senza attaccarlo; con meno di metà lo uccide; senza nessun prop prende tutti.

Voto impostore: durante un briefing o la decisione il Centralinista può avviarlo (una volta per atto). Ogni giocatore vivo, Centralinista compreso, vota dal proprio dispositivo entro 60 secondi ed esce il più votato; con la parità o senza voti non esce nessuno. Cacciare un Centralinista innocente fa perdere; se era l’Impostore il server ne sorteggia un altro. Il voto sull’entità chiude la partita: entità giusta e Impostore fuori è vittoria, solo entità giusta è vittoria a metà, entità sbagliata è sconfitta.
