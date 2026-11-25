#!/usr/bin/env bash
# Prueba de humo en el emulador de Android: instala el APK de depuración, abre la app y ejecuta
# una prueba de interfaz a través de las herramientas de depuración del WebView (CDP).
set -x
mkdir -p emulador
adb install -r Finanzas-depuracion.apk
adb shell am start -n es.miguelae9.finanzas/.MainActivity
sleep 15
adb exec-out screencap -p > emulador/01-inicio.png
PID=$(adb shell pidof es.miguelae9.finanzas | tr -d '\r')
echo "pid=$PID"
adb forward tcp:9222 localabstract:webview_devtools_remote_$PID
node tools/prueba-emulador.mjs 2>&1 | tee emulador/prueba.txt
RES=${PIPESTATUS[0]}
# reiniciar la app y comprobar que los datos siguen ahí
adb shell am force-stop es.miguelae9.finanzas
sleep 2
adb shell am start -n es.miguelae9.finanzas/.MainActivity
sleep 12
PID=$(adb shell pidof es.miguelae9.finanzas | tr -d '\r')
adb forward --remove-all
adb forward tcp:9222 localabstract:webview_devtools_remote_$PID
FASE=reinicio node tools/prueba-emulador.mjs 2>&1 | tee -a emulador/prueba.txt
RES2=${PIPESTATUS[0]}
adb exec-out screencap -p > emulador/03-tras-reinicio.png
adb logcat -d | grep -iE "capacitor|chromium|AndroidRuntime|SyncFolder" | tail -200 > emulador/logcat.txt
test "$RES" = 0 && test "$RES2" = 0
