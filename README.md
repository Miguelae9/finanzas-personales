# finanzas-personales

App gratuita de control financiero personal para **Android** y **Windows 11**. Registra gastos, ingresos, traspasos, inversiones y préstamos, y muestra el patrimonio, su evolución y la distribución frente a objetivos (15 % líquido · 75 % fondos · 10 % ETFs y otros).

- 100 % local y sin conexión: no hay servidor, nube ni cuentas.
- Sincronización automática en ambos sentidos a través de una carpeta compartida con **Syncthing-Fork** (Android) y Syncthing (Windows).
- Interfaz en español y en euros, solo en modo oscuro.
  - 16 temas por dispositivo (14 oscuros y 2 claros).
  - Modo discreto que oculta los importes.
- Gastos, ingresos, traspasos y aportaciones fijos (mensual, anual o cada N meses), con ids deterministas por periodo para que no se dupliquen entre dispositivos, y aviso de saldo insuficiente.
- Presupuestos mensuales por categoría y aviso de valoraciones antiguas.
- Diseño adaptativo con consultas de contenedor: las tarjetas se reparten en 1, 2 o 3 columnas según el ancho disponible. Se audita con `tools/auditoria.mjs` en 10 anchos, de 320 a 1920 px.

👉 **Guía de uso (instalación, Syncthing y copias):** [docs/GUIA.md](docs/GUIA.md)

## Descargas

Cada push a `main` compila, prueba y publica (o actualiza) la Release `v<versión de package.json>` con:

| Archivo | Para |
|---|---|
| `Finanzas-x.y.z.apk` | Android 7 o superior |
| `Finanzas-Instalador-x.y.z.exe` | Windows (instalador por usuario, sin permisos de administrador) |
| `Finanzas-Portable-x.y.z.exe` | Windows sin instalar |


## Decisión técnica

| Opción | Por qué sí o por qué no |
|---|---|
| **Web (TypeScript + React) + Capacitor (Android) + Electron (Windows)** ✅ | Una sola base de código. Un plugin nativo pequeño (Java) da acceso persistente a la carpeta de Syncthing mediante el Storage Access Framework, y Electron accede a disco directamente. La lógica se prueba en Node, sin emuladores. Compilación gratuita en GitHub Actions. |
| PWA pura | Chrome en Android no permite elegir y conservar una carpeta arbitraria, así que no podría leer ni escribir en la carpeta de Syncthing. |
| Flutter / .NET MAUI | Funcionarían, pero suman más código nativo y el acceso a carpetas depende de plugins de terceros. No aportan nada que la opción elegida no cubra. |

## Arquitectura

```
src/core/      lógica pura (sin interfaz): importes en céntimos, unidades decimales exactas (BigInt),
               registro de operaciones con reloj HLC, cálculos, CSV, copia JSON, demo del Excel
src/platform/  IndexedDB (almacén local) y adaptadores de carpeta: Android (SAF), Windows (Electron), navegador
src/ui/        interfaz React
android/       proyecto Capacitor + SyncFolderPlugin.java
electron/      proceso principal y preload de Windows
tests/         pruebas unitarias e integración de sincronización (Vitest)
tools/         prueba E2E con dos instancias Electron, prueba en emulador Android, generación de iconos y demo
```

### Datos y sincronización
- Cada cambio es una **operación inmutable** (`id`, `hlc`, `dispositivo`, `colección`, `registro`, `datos`, `prev`) y se guarda en IndexedDB.
- Los saldos, unidades y totales **no se guardan**: se recalculan siempre a partir de los registros, así ambos dispositivos cuadran.
- Cada dispositivo escribe lotes de operaciones como **archivos nuevos en su propia subcarpeta**: `FinanzasSync/v1/<dispositivo>/<marca>-<n>.json`. Nunca modifica archivos de otro dispositivo, por lo que Syncthing no genera conflictos de archivo.
- La app lee los archivos nuevos al abrirse, al volver a primer plano y cada 20 s.
  - Las operaciones ya conocidas se ignoran (por `id`), así que releer un archivo no duplica nada.
  - Un archivo a medio transferir se reintenta más tarde.
- **Ediciones simultáneas:** gana la versión con mayor HLC, que es determinista y da el mismo resultado en ambos dispositivos. Si ninguna versión desciende de la otra (cadena `prev`), se avisa al usuario y puede elegir. Su elección se propaga y cierra el aviso en el otro dispositivo.
- Los datos iniciales (categorías, objetivos, cuenta «Efectivo») y la demo tienen ids deterministas, así que no se duplican al cargarlos en los dos dispositivos.
- La app hace una copia JSON completa semanal en `FinanzasSync/copias/` y conserva las 8 últimas por dispositivo.

## Desarrollo

```bash
npm ci
npm run dev            # navegador en http://localhost:5173
npm test               # pruebas
npm run typecheck
npm run build && npx cap sync android && (cd android && ./gradlew assembleRelease)   # APK (requiere SDK de Android)
npm run dist:win       # .exe (en Windows o en el runner de CI)
xvfb-run -a node tools/e2e-electron.mjs   # E2E de sincronización con dos apps de escritorio (Linux)
```

Para publicar una versión nueva, sube `version` en `package.json` y haz push a `main`. La versión de Android (`versionCode`) aumenta sola con cada compilación.

### Pruebas automáticas en CI
- **tests:** tipos, pruebas unitarias e integración de sincronización, y E2E con dos instancias reales de la app de escritorio.
- **android-emulador:** instala el APK en un emulador Android 14 y comprueba lo siguiente:
  - registra un gasto sin desplazamiento horizontal a 320 px;
  - elige la carpeta con el selector real del sistema;
  - comprueba que la app escribe sus archivos y aplica uno «recibido de Syncthing» sin duplicarlo;
  - tras reiniciar, comprueba que los datos y el permiso de la carpeta se conservan.

### Firma del APK
Por defecto se firma con `android/app/debug.keystore`, una clave de depuración pública (contraseña `android`) que se incluye para que cada versión se instale encima de la anterior.

Si quieres una clave privada, crea estos secretos del repositorio:
- `ANDROID_KEYSTORE_B64` (keystore en base64)
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

Ten en cuenta que cambiar de clave obliga a desinstalar una vez. Los datos vuelven al conectar de nuevo la carpeta de Syncthing.

## Privacidad
El repositorio no contiene datos financieros reales, copias ni credenciales. `.gitignore` excluye `FinanzasSync/`, `copia-*.json` y `*.backup.json`. La demo usa los datos ficticios de `Registro Financiero.xlsx` (`tools/excel_a_demo.py`).
