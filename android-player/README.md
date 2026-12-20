# Liberate Player per Android

Apri questa cartella in Android Studio come progetto Gradle.

## Requisiti

- Android Studio con JDK 17 e Android SDK 35.
- Connessione Internet per la prima sincronizzazione Gradle.
- Un dispositivo Android 8 o superiore oppure un emulatore.

## Collegamento locale

Avvia il backend dalla cartella principale con `npm start`. Con un emulatore o un telefono USB collegato tramite ADB esegui

```powershell
adb reverse tcp:3000 tcp:3000
```

Nell'app debug usa `http://127.0.0.1:3000` e un token giocatore da demo-credentials.json. Il microfono viene richiesto quando si accetta una chiamata. Per un server remoto usa un'origine HTTPS raggiungibile, WSS e TURN per le chiamate su reti differenti.

## Struttura

MainActivity.kt contiene accesso nativo, stato della partita, check-in e uscita dalla base. Il pannello comunicazioni utilizza la pagina web condivisa in una WebView limitata all'origine del server. I token restano nella sessione in memoria e nello storage della WebView durante la sessione.

HTTP locale è consentito solo nella variante debug. La variante release richiede HTTPS. Il progetto usa il wrapper Gradle incluso.

```powershell
.\gradlew.bat :app:assembleDebug
```

Il file APK viene creato in app/build/outputs/apk/debug/.
