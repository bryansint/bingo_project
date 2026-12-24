# 01 · Arquitectura y Red Wi-Fi

## Visión general
El sistema sigue una arquitectura cliente-servidor ligera sobre **HTTP/1.1 + Server-Sent Events (SSE)**:
- El **servidor Node.js** (`src/server/index.js`) actúa como única fuente de verdad del estado de la partida (`GameStore`).
- El **frontend React** se compila con Vite en `dist/` y es servido directamente por el mismo servidor HTTP, evitando problemas de CORS y simplificando la ejecución a un único proceso Node.js.

## Detección de IP local Wi-Fi (`src/server/network.js`)
Al arrancar, `getLanAddresses(port)` inspecciona `os.networkInterfaces()` buscando direcciones IPv4 no internas y las ordena mediante `scoreInterface()`:
1. Prioriza interfaces `Wi-Fi` / `WLAN` (+50) y `Ethernet` (+35), así como rangos privados típicos `192.168.x.x` (+30).
2. Penaliza adaptadores virtuales habituales en Windows (`vEthernet`, `WSL`, `Hyper-V`, `Docker`, `VMware`, `VirtualBox`, `Tailscale`, `ZeroTier`) con `-100`.
3. De este modo, el enlace principal abierto por `--open` y mostrado en la interfaz corresponde a la red Wi-Fi real del hogar (permitiendo controlar la vista Anfitrión tanto desde el PC como desde el móvil).

## Gestión de puertos
- Puerto inicial por defecto: **`4090`** (configurable con la variable de entorno `PORT`).
- Si el puerto está ocupado (`EADDRINUSE` / `EACCES`), el servidor prueba automáticamente los siguientes puertos consecutivos (hasta +25) antes de fallar.

## Generador de QR local (`src/server/qrGenerator.js`)
- Implementa la especificación estándar QR en **modo Byte** con **corrección de errores nivel M (ECC-M)** para versiones `1` a `6` (hasta 106 bytes UTF-8).
- Calcula los codewords de corrección **Reed-Solomon sobre GF(256)** (`0x11d`), aplica las 8 máscaras posibles seleccionando la de menor penalización y genera un `<svg>` con `shape-rendering="crispEdges"`.
- No depende de librerías externas ni APIs online.

## Sincronización y recuperación ante suspensión móvil
- Los clientes mantienen una conexión `EventSource('/api/events')` gestionada por `useBingoSSE.js`.
- En iOS Safari y Android Chrome, bloquear la pantalla puede pausar SSE. Al volver a primer plano (`document.visibilityState === 'visible'`), el hook:
  1. Reconecta `EventSource` si estaba cerrado.
  2. Ejecuta `onWakeSync()` (`/api/state` en anfitrión o `/api/player/me` en jugador) para recuperar bolas, ganadores o cambios de ronda ocurridos mientras el dispositivo dormía.
- Si el móvil permanece inactivo durante un reinicio del servidor (`404` en `/api/player/me`), `PlayerPage` re-registra automáticamente al jugador manteniendo su nickname y abre el aviso de nueva partida.
