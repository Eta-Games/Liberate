# Contratto e architettura

## Azioni

| Tipo | Attore | Payload |
| --- | --- | --- |
| GPS | giocatore vivo | x, y in metri locali |
| REQUEST_CHECKIN | esploratore | vuoto |
| APPROVE_CHECKIN | host | target |
| LEAVE_BASE | giocatore vivo | vuoto |
| HANDOFF | host | target vivo in base |
| BLE_CONFIRM | impostore | target, foreground, rssi, observedAt, arrived per host |
| ADVANCE | host | vuoto |
| VOTE | host in LAST_MAN_STANDING | vuoto |
| BUY | host | item |
| SHADOW | impostore | item |

observedAt usa millisecondi Unix. Il server confronta la propria ora con il timestamp. I client devono conservare la chiave di una richiesta fino alla conferma. La risposta include la versione dello stato. Il server serializza gli aggiornamenti con transazioni SQLite.

## Distribuzione prevista

Il client host usa un browser o un contenitore desktop. Il client mobile usa un archivio locale per le richieste pendenti, un adattatore GPS e un adattatore BLE. Il backend gestisce autenticazione, stato, autorizzazioni e distribuzione degli aggiornamenti. Il worker possiede l'autorità sulle eliminazioni delle entità. Un servizio SFU separato gestirà audio, segnalazione e TURN. Il servizio immagini conserverà originali privati e render compositi autorizzati.

Per scalare oltre un processo, assegnare ogni partita a un singolo proprietario e distribuire gli eventi tramite un outbox transazionale. Le letture dei client devono essere filtrate per ruolo. L'implementazione attuale è un prototipo locale a processo singolo.

## Telemetria e affidabilità

Le coordinate sono in un piano locale. La conversione da latitudine e longitudine richiede un'origine comune e un controllo della precisione. Il worker usa solo posizioni recenti, segmenti di movimento e un avviso prima dell'eliminazione. Il campionamento GPS è indipendente dai comandi affidabili. In produzione, una coda limitata con priorità deve preservare i comandi e aggregare la telemetria arretrata durante l'aggro. I log non devono contenere token.

## Sicurezza sul campo

Usare un'area concordata e percorsi sicuri. Gli eventi di eliminazione sono virtuali e non richiedono contatto fisico. Prevedere pausa immediata, uscita volontaria e una modalità senza posizione per chi non acconsente. La verifica BLE del prototipo usa dati dichiarati dal client e richiede un protocollo autenticato prima dell'uso competitivo.
