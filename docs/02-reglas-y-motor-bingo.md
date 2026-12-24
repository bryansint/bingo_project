# 02 · Reglas y Motor de Bingo (90 Bolas)

## Formato oficial del cartón español (`src/server/bingoEngine.js`)
Cada cartón generado cumple las reglas tradicionales del bingo español de 90 números:
- Matriz de **3 filas × 9 columnas**.
- Exactamente **15 números** por cartón (**5 números y 4 huecos por fila**).
- Distribución por decenas en columnas:
  - Columna 0: `1–9`
  - Columnas 1–7: `10–19`, `20–29`, …, `70–79`
  - Columna 8: `80–90`
- Cada columna contiene entre `1` y `3` números ordenados de forma ascendente de arriba abajo.

## Tiras de 6 cartones sin repetidos (`generateStrip`)
- Una tira consta de **6 cartones** donde los **90 números (`1–90`) aparecen exactamente una vez** repartidos entre los 6 cartones (`6 × 15 = 90`).
- Cuando un jugador pide `1`, `2` o `3` cartones virtuales, todos provienen de la misma tira para garantizar que **ningún número se repita entre sus propios cartones**.
- La vista `/print` usa `generateStrip()` directamente para generar tiras completas imprimibles en formato A4.

## Ciclo de vida de una partida (`GameStore`)
1. **Unión de jugadores**: Cada jugador escanea el QR (o abre `/play`), introduce un **nickname único** (`>= 2` caracteres, validado sin distinguir mayúsculas) y elige `1`, `2` o `3` cartones.
2. **Extracción de bolas**:
   - `spinStart()` selecciona de forma uniforme (`crypto.randomInt`) una bola de `remaining`, bloquea el bombo (`isSpinning = true`, con liberación automática tras 12 s como salvaguarda ante caídas de red) y emite `spin_start`.
   - Al concluir la animación 3D del bombo, el anfitrión confirma con `reveal()`, que pasa la bola a `drawnHistory` y emite `ball_drawn`.
3. **Marcado manual y verificación**:
   - No hay auto-marcado ni pistas visuales sobre qué números han salido en el cartón: cada jugador toca con el dedo sus casillas.
   - Al pulsar **✨ ¡Línea!** o **🏆 ¡Bingo!**, `claimPlayer()` evalúa `evaluateCard(grid, drawnSet, markedSet)` en el servidor:
     - Exige que el jugador haya marcado con el dedo los 5 números de la fila (o los 15 del cartón).
     - Exige que todos esos números hayan salido realmente en `drawnHistory`.
   - Si es falso, devuelve un aviso privado al jugador sin interrumpir la partida.
   - Si la **Línea** es válida, se marca `lineaAwarded = true` y se celebra en toda la mesa.
   - Si el **Bingo** es válido, se establece `gameOver = true`, se registra el ganador, se bloquean nuevos giros y se emite `game_over`.
4. **Nueva partida (`reset`)**:
   - Incrementa `round`, limpia el tablero `1–90` y los premios, regenera automáticamente cartones nuevos para todos los jugadores conectados y emite `game_reset` para mostrarles el aviso de nueva ronda.
