@echo off
setlocal EnableExtensions
chcp 65001 >nul
title Liberate - Backend
cd /d "%~dp0"

rem Uso: avvia-backend.bat [/nopause]   (/nopause per quando lo lancia il client)
set "CRED=%~dp0turn-credenziali.json"
set "ICE_TMP=%TEMP%\liberate-ice.json"
set "TUNNEL_TITLE=Liberate - Tunnel"

echo ==========================================
echo   Liberate - avvio backend
echo ==========================================

rem --- 1) Node.js ---
where node >nul 2>&1 || (echo [ERRORE] Node.js non trovato. Installalo da https://nodejs.org & goto :fail)
node -e "process.exit(Number(process.versions.node.split('.')[0])>=22?0:1)" || (echo [ERRORE] Serve Node 22 o superiore. & goto :fail)

rem --- 2) Dipendenze ---
if not exist node_modules (
  echo Installo le dipendenze...
  call npm install || goto :fail
)

rem --- 3) Tailscale: se non e' collegato fa fare l'accesso ---
where tailscale >nul 2>&1 || (echo [ERRORE] Tailscale non trovato. Installalo da https://tailscale.com/download & goto :fail)
tailscale status >nul 2>&1
if errorlevel 1 (
  echo.
  echo Tailscale non e collegato. Fai l'accesso con il link che compare qui sotto...
  tailscale up || goto :fail
)

rem --- 4) Credenziali TURN da turn-credenziali.json ---
rem Formato semplice: {"host":"it.relay.metered.ca","username":"...","credential":"...","googleMapsKey":"..."}
rem In alternativa il file puo contenere direttamente l'elenco iceServers.
if not exist "%CRED%" (
  echo {"host":"it.relay.metered.ca","username":"INCOLLA-USERNAME","credential":"INCOLLA-PASSWORD","googleMapsKey":""}>"%CRED%"
  echo.
  echo Ho creato turn-credenziali.json. Compilalo con username e password di Metered e rilancia.
  start "" notepad "%CRED%"
  goto :fail
)
findstr /c:"INCOLLA" "%CRED%" >nul 2>&1 && (echo [ERRORE] turn-credenziali.json non e compilato. & start "" notepad "%CRED%" & goto :fail)
node -p "const j=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')),h=j.host||'it.relay.metered.ca';if(!Array.isArray(j)&&!(j.username&&j.credential))throw Error('mancano username e credential');JSON.stringify(Array.isArray(j)?j:[{urls:'stun:stun.relay.metered.ca:80'},{urls:['turn:'+h+':80','turn:'+h+':80?transport=tcp','turn:'+h+':443','turns:'+h+':443?transport=tcp'],username:j.username,credential:j.credential}])" "%CRED%" > "%ICE_TMP%"
if errorlevel 1 (echo [ERRORE] turn-credenziali.json non valido. & del "%ICE_TMP%" >nul 2>&1 & goto :fail)
set /p ICE_SERVERS_JSON=<"%ICE_TMP%"
del "%ICE_TMP%" >nul 2>&1

rem --- 4b) Chiave Google Maps (facoltativa): campo googleMapsKey, se vuoto si usa OpenStreetMap ---
node -p "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).googleMapsKey||''" "%CRED%" > "%ICE_TMP%"
set /p GOOGLE_MAPS_KEY=<"%ICE_TMP%"
del "%ICE_TMP%" >nul 2>&1
if defined GOOGLE_MAPS_KEY (echo Mappa: Google Maps) else (echo Mappa: OpenStreetMap, googleMapsKey non impostata)

rem --- 5) Indirizzo pubblico (salvato in tunnel-url.txt per il client) ---
node -p "'https://'+JSON.parse(require('child_process').execSync('tailscale status --json',{encoding:'utf8'})).Self.DNSName.replace(/\.$/,'')" > "%~dp0tunnel-url.txt"
set /p PUBLIC_URL=<"%~dp0tunnel-url.txt"

rem --- 6) Tunnel in una finestra a parte ---
start "%TUNNEL_TITLE%" cmd /k "tailscale funnel 3000"

echo.
echo   Indirizzo per i giocatori:  %PUBLIC_URL%/login
echo   (salvato anche in tunnel-url.txt)
echo   Per fermare tutto premi Ctrl+C in questa finestra.
echo.

rem --- 7) Server (resta in primo piano con i log) ---
call npm start
set "RC=%ERRORLEVEL%"
taskkill /fi "WINDOWTITLE eq %TUNNEL_TITLE%*" /t /f >nul 2>&1
endlocal & exit /b %RC%

:fail
echo.
if /i not "%~1"=="/nopause" pause
exit /b 1
