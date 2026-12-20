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

Il primo avvio genera demo-credentials.json. Il login seleziona l'area in base al ruolo verificato dal server. Conserva i token con cura.

## Android

Apri [android-player](android-player/README.md) in Android Studio. Il progetto contiene accesso e controlli partita Kotlin con un pannello WebView per segnali e chiamate.

## Comunicazioni

Il Centralinista può inviare segnali e chiamare un giocatore connesso. L'altra persona accetta la chiamata e autorizza il microfono. WebRTC usa TURN se configurato tramite ICE_SERVERS_JSON. Per accesso remoto servono HTTPS e WSS tramite reverse proxy. Il backend ascolta su loopback.

```powershell
$env:ICE_SERVERS_JSON='[{"urls":"turns:turn.example.org:5349","username":"utente","credential":"credenziale"}]'
```

Usare credenziali TURN temporanee in produzione. Le chiamate su reti mobili richiedono una configurazione di rete funzionante.
