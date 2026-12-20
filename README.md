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

Apri `/login` e scegli **Crea stanza** per avviare una partita come host. Il codice casuale viene mostrato nella console Centralinista. Gli altri giocatori aprono lo stesso indirizzo del PC host e inseriscono il codice. Il codice a 9 cifre è selezionato per impostazione predefinita; è disponibile anche quello a 4 cifre.

Per collegare altri dispositivi alla rete locale, trova l'indirizzo IPv4 del PC host con `ipconfig` e fai aprire ai giocatori `http://INDIRIZZO-IP:3000/login` (per esempio `http://192.168.1.20:3000/login`). Tutti devono usare la stessa rete Wi-Fi. Se Windows chiede di consentire Node.js sulla rete privata, consenti l'accesso. Il server ascolta sulle interfacce di rete del PC.

Il primo avvio crea anche una sessione demo in `demo-credentials.json`, utile per prove manuali.

## Android

Apri [android-player](android-player/README.md) in Android Studio. Il progetto contiene accesso e controlli partita Kotlin con un pannello WebView per segnali e chiamate.

## Comunicazioni

Il Centralinista può inviare segnali e chiamare un giocatore connesso. L'altra persona accetta la chiamata e autorizza il microfono. WebRTC usa TURN se configurato tramite ICE_SERVERS_JSON. Per accesso remoto servono HTTPS e WSS tramite reverse proxy. Il backend ascolta su loopback.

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

Il server controlla ogni 5 secondi che i telefoni rispondano (ping WebSocket). Un client sparito viene chiuso entro ~10 s e la sua chiamata termina.
