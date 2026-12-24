# Contexto del Proyecto — Bingo de Nochebuena (90 Bolas · React + Node.js Wi-Fi)

Este archivo está pensado para dar **contexto inmediato** a cualquier agente de IA (Antigravity u otro IDE) o desarrollador que trabaje sobre este repositorio.

---

## 1. Propósito del sistema
Aplicación web local multijugador de **Bingo español de 90 bolas** para jugar en familia en la misma red Wi-Fi:
- **Anfitrión (`/`)**: Pantalla de control (PC, TV o móvil del anfitrión) con un **bombo 3D interactivo en `<canvas>`**, tablero `1–90`, historial de bolas recientes, lista de jugadores conectados, código QR / enlace con la IP Wi-Fi local y comprobador rápido para cartones físicos.
- **Jugadores (`/play` o `/jugar`)**: Interfaz móvil *responsive* (Android e iOS) donde cada familiar introduce un **nickname único**, recibe `1`, `2` o `3` cartones españoles `3×9` sin números repetidos entre ellos, **marca los números manualmente con el dedo** y pulsa **✨ ¡Línea!** o **🏆 ¡Bingo!** para que el servidor valide la jugada y detenga la partida al haber ganador.
- **Impresión (`/print` o `/imprimir`)**: Generador de hojas A4 con tiras completas de 6 cartones (`1–90` sin repetirse).

> **Sin costes ni APIs de pago**: No usa servicios externos en tiempo real ni APIs de voz de pago. El canto de números usa la API nativa del navegador `window.speechSynthesis`, los efectos usan `AudioContext` (Web Audio API) y los QR se generan localmente en SVG.

---

## 2. Arquitectura y estructura de carpetas

```
rueda_bingo/
├── contexto.md                      # Este resumen técnico de contexto rápido
├── package.json                     # Scripts npm y dependencias (react, react-dom, vite)
├── .gitignore
├── docs/                            # Documentación funcional detallada
│   ├── 01-arquitectura-y-red.md     # Flujo HTTP/SSE, detección IP Wi-Fi, puertos y QR
│   ├── 02-reglas-y-motor-bingo.md   # Algoritmo de cartones 3x9, tiras, validación y rondas
│   └── 03-interfaz-y-audio.md       # Bombo 3D, vistas React, responsive iOS/Android y audio
├── script/                          # Scripts de ejecución, deploy y pruebas
│   ├── INICIAR_BINGO.bat            # Lanzador Windows (build si falta dist/ + arranque --open)
│   ├── deploy_local.bat             # Pide comentario de commit y sube cambios a GitHub
│   └── test-e2e.mjs                 # Suite E2E (motor, QR, API HTTP, rondas y claims)
├── src/
│   ├── server/                      # Backend Node.js (cero dependencias externas)
│   │   ├── index.js                 # Servidor HTTP, rutas API, SSE y servicio de dist/ (SPA)
│   │   ├── gameStore.js             # Estado en memoria, rondas, jugadores y validación de claims
│   │   ├── network.js               # Detección y ranking de IPv4 Wi-Fi/LAN + openBrowser
│   │   ├── bingoEngine.js           # Generador oficial 3x9, tiras de 6 y evaluateCard()
│   │   └── qrGenerator.js           # Generador estándar QR SVG (Byte mode, ECC-M, v1-v6)
│   └── client/                      # Frontend React + Vite
│       ├── index.html
│       ├── vite.config.mjs          # root = src/client, outDir = ../../dist, proxy /api -> 4090
│       └── src/
│           ├── main.jsx / App.jsx   # Enrutado ligero por pathname (/, /play, /print)
│           ├── hooks/useBingoSSE.js # Suscripción EventSource + recuperación visibilitychange
│           ├── utils/               # audio.js (Web Audio + Speech), bingoWords.js
│           ├── styles/              # theme.css, host.css, player.css, print.css
│           ├── components/          # BingoDrum3D, Board90, CardChecker, QrModal, BingoTicket, FestiveOverlays
│           └── pages/               # HostPage, PlayerPage, PrintPage
└── dist/                            # Bundle React compilado (generado por `npm run build`)
```

---

## 3. Comandos principales

```powershell
# Instalar dependencias (solo la primera vez)
npm install

# Compilar el frontend React hacia dist/
npm run build

# Arrancar el servidor (puerto por defecto 4090, auto-incrementa si está ocupado)
npm start

# Arrancar y abrir automáticamente el navegador con la IP Wi-Fi local
npm run start:open

# Modo desarrollo Vite (con hot reload en :5173 y proxy /api a :4090)
npm run dev:server
npm run dev:client

# Ejecutar tests E2E y validación de motor/QR/API
npm test

# Subir cambios locales a GitHub (pide mensaje de commit)
npm run deploy
```

En Windows también se puede hacer doble clic sobre `script/INICIAR_BINGO.bat` para jugar o sobre `script/deploy_local.bat` para subir cambios a GitHub.

---

## 4. Contrato resumido de la API y eventos SSE

### Endpoints HTTP (`src/server/index.js`)
- `GET /api/events` — Stream `text/event-stream` (SSE). Emite `init` al conectar y *keep-alive* cada 20 s.
- `GET /api/state` — Snapshot JSON del estado público (`round`, `drawnHistory`, `remainingCount`, `isSpinning`, `lineaAwarded`, `gameOver`, `winners`, `claims`, `players`).
- `GET /api/network` — Lista ordenada de interfaces IPv4 locales (`hostUrl`, `playUrl`, `hostQrSvg`, `qrSvg`).
- `GET /api/qr?url=...` — Devuelve un código QR en SVG.
- `GET /api/print-strip?strips=2` — Genera `N` tiras de 6 cartones (`1–90` por tira).
- `POST /api/host/spin-start` — Inicia un giro si `!gameOver` (con timeout de seguridad de 12 s) y elige `pendingNumber`.
- `POST /api/host/reveal` — Confirma `pendingNumber` en `drawnHistory` y emite `ball_drawn`.
- `POST /api/host/undo` — Revierte la última bola y recalcula premios válidos.
- `POST /api/host/reset` — Incrementa `round`, limpia tablero/premios y **regenera cartones nuevos** para todos los jugadores conectados; emite `game_reset`.
- `POST /api/host/celebrate` — Celebración manual de Línea/Bingo desde la mesa.
- `POST /api/host/remove-player` — Elimina un jugador desconectado o duplicado.
- `GET /api/player/me?playerId=...` — Recupera el jugador y estado actual (usado en cambio de ronda o al desbloquear el móvil).
- `POST /api/player/join` — Registra o actualiza un jugador por nickname único (`>= 2` caracteres) y genera `1–3` cartones.
- `POST /api/player/cards` — Regenera `1–3` cartones (bloqueado si la ronda está en curso).
- `POST /api/player/claim` — Verifica `{ playerId, type, cardIndex, marked }`: exige tanto marcado manual del jugador como coincidencia real con `drawnHistory`.

### Eventos SSE emitidos
`init`, `spin_start`, `ball_drawn`, `players_update`, `state_sync`, `game_reset`, `claim_verified`, `game_over`.
