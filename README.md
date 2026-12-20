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
