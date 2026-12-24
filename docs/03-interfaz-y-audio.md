# 03 · Interfaz React, Bombo 3D y Audio

## Motor 3D del Bombo (`src/client/src/components/BingoDrum3D.jsx`)
- Renderizado sobre `<canvas>` con escalado HiDPI (`devicePixelRatio` hasta `2x`) y `ResizeObserver`.
- Proyección 3D en perspectiva (`CAM_DIST`, `CAM_YAW`, `CAM_PITCH`) con ordenación por profundidad (*painter's algorithm* sobre eje `z`) mezclando segmentos de la jaula esférica, paletas mezcladoras internas, eje, manivela y todas las bolas restantes.
- Simulación física 3D simplificada: gravedad, arrastre tangencial al girar, turbulencia y separación suave esfera-esfera para que las bolas se apilen de forma natural en la base.
- Soporta modo **local** (`startSpin(winner)`) para el anfitrión que pulsa girar y modo **remoto** (`startRemoteSpin()`) para pantallas anfitrión secundarias (p. ej. TV abierta mientras se controla desde el móvil).

## Vistas principales
- **Anfitrión (`HostPage.jsx`)**:
  - Cabecera con la IP Wi-Fi copiable, contadores, accesos a `/print` y modal **📱 Enlaces / QR** (con pestañas para Jugadores `/play` y Control móvil `/`).
  - Bombo 3D, bola protagonista con lectura en palabras (`bingoWords.js`), tablero `1–90` (`Board90.jsx`), gestión de jugadores conectados (con opción `×` para quitar duplicados) y comprobador manual (`CardChecker.jsx`).
  - **Dock inferior fijo en móvil (`<= 768px`)** para girar o parar el bombo desde cualquier punto de la pantalla.
- **Jugador móvil (`PlayerPage.jsx`)**:
  - Diseño *mobile-first* adaptado a Android e iOS (`100dvh`, `env(safe-area-inset-*)`, `touch-action: manipulation`, inputs de `1rem` para evitar zoom automático en iOS).
  - Barra de estado en vivo con ronda actual, jugadores en la mesa, disponibilidad de Línea, última bola + anteriores y modal automático al iniciar una nueva ronda.
- **Impresión (`PrintPage.jsx`)**:
  - Generador de 1 a 4 tiras (6 a 24 cartones) con estilos `@media print` optimizados para papel A4 o PDF.

## Audio y síntesis de voz (`src/client/src/utils/audio.js`)
- **Efectos de sonido**: generados localmente mediante `AudioContext` (clacks mecánicos del bombo, toque de ficha, campana de bola y fanfarrias de Línea/Bingo).
- **Voz**: utiliza `window.speechSynthesis` (Web Speech API integrada en el navegador en `es-ES`). **No realiza peticiones a APIs externas ni tiene coste alguno.**
- En iOS Safari el contexto de audio se desbloquea en la primera interacción táctil del usuario.
