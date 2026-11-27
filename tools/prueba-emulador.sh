#!/usr/bin/env bash
# Prueba en el emulador de Android: instala el APK de depuración y ejecuta tools/prueba-emulador.mjs por fases.
set -x
mkdir -p emulador
adb install -r Finanzas-depuracion.apk
adb shell am start -n es.miguelae9.finanzas/.MainActivity
sleep 15
adb exec-out screencap -p > emulador/01-inicio.png
R=0
FASE=inicial node tools/prueba-emulador.mjs 2>&1 | tee emulador/prueba.txt; R=$((R + PIPESTATUS[0]))
FASE=carpeta node tools/prueba-emulador.mjs 2>&1 | tee -a emulador/prueba.txt; R=$((R + PIPESTATUS[0]))
adb shell ls -R /sdcard/Finanzas >> emulador/prueba.txt
adb shell am force-stop es.miguelae9.finanzas
sleep 2
adb shell am start -n es.miguelae9.finanzas/.MainActivity
sleep 12
FASE=reinicio node tools/prueba-emulador.mjs 2>&1 | tee -a emulador/prueba.txt; R=$((R + PIPESTATUS[0]))
adb exec-out screencap -p > emulador/03-tras-reinicio.png
adb logcat -d | grep -iE "capacitor|AndroidRuntime|SyncFolder" | tail -200 > emulador/logcat.txt
adb logcat -d | grep -iE "FATAL|AndroidRuntime: |crash" | tail -30
exit $R
