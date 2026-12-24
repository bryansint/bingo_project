import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { generateStrip, evaluateCard } = require('../src/server/bingoEngine.js');
const { generateQRMatrix, generateQRSVG } = require('../src/server/qrGenerator.js');

// 1. Validar 50 tiras completas (300 cartones)
const colRanges = [[1, 9], [10, 19], [20, 29], [30, 39], [40, 49], [50, 59], [60, 69], [70, 79], [80, 90]];
for (let s = 0; s < 50; s++) {
  const strip = generateStrip();
  assert.strictEqual(strip.length, 6);
  const allNums = new Set();
  for (const grid of strip) {
    assert.strictEqual(grid.length, 3);
    let total = 0;
    for (let r = 0; r < 3; r++) {
      assert.strictEqual(grid[r].length, 9);
      const rowCount = grid[r].filter(x => x !== null).length;
      assert.strictEqual(rowCount, 5);
      total += rowCount;
    }
    assert.strictEqual(total, 15);
    for (let c = 0; c < 9; c++) {
      const colVals = [grid[0][c], grid[1][c], grid[2][c]].filter(x => x !== null);
      assert(colVals.length >= 1 && colVals.length <= 3);
      for (let k = 0; k < colVals.length; k++) {
        assert(colVals[k] >= colRanges[c][0] && colVals[k] <= colRanges[c][1]);
        if (k > 0) assert(colVals[k] > colVals[k - 1]);
        allNums.add(colVals[k]);
      }
    }
  }
  assert.strictEqual(allNums.size, 90);
}
console.log('✓ Motor 90 bolas (50 tiras / 300 cartones) OK');

// 2. Validar QR SVG
const qr = generateQRMatrix('http://192.168.1.40:4090/play');
assert(qr.size >= 29 && qr.matrix.length === qr.size);
assert.strictEqual(qr.matrix[0][0], 1);
assert.strictEqual(qr.matrix[1][1], 0);
const svg = generateQRSVG('http://192.168.1.40:4090/play');
assert(svg.startsWith('<svg') && svg.includes('</svg>'));
console.log('✓ Generador QR SVG OK (matriz', qr.size + 'x' + qr.size + ')');

// 3. Prueba E2E contra el servidor real (dist/ compilado + API + rondas + claims)
const srv = spawn(process.execPath, ['src/server/index.js'], {
  env: { ...process.env, PORT: '4395' }
});

srv.stderr.on('data', d => console.error('SRV ERR:', d.toString()));

let started = false;
const timer = setTimeout(() => {
  console.error('Timeout esperando al servidor');
  srv.kill();
  process.exit(1);
}, 9000);

srv.stdout.on('data', async d => {
  if (started || !d.toString().includes('SERVIDOR LISTO')) return;
  started = true;
  clearTimeout(timer);

  try {
    const base = 'http://127.0.0.1:4395';

    // Rutas SPA React y APIs
    for (const p of ['/', '/play', '/print', '/api/network', '/api/state', '/api/print-strip?strips=2']) {
      const r = await fetch(base + p);
      assert.strictEqual(r.status, 200, 'GET ' + p);
    }

    // Validación nickname
    const badJoin = await fetch(base + '/api/player/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'X', cardCount: 1 })
    });
    assert.strictEqual(badJoin.status, 400);

    const joinRes = await (await fetch(base + '/api/player/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Lucia', cardCount: 1 })
    })).json();
    const card = joinRes.player.cards[0].grid;
    const row0 = card[0].filter(n => n !== null);
    const allNums = card.flat().filter(n => n !== null);
    const oldCardId = joinRes.player.cards[0].id;

    // Sin marcas -> rechazado
    let claim = await (await fetch(base + '/api/player/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: joinRes.player.id, type: 'linea', cardIndex: 0, marked: [] })
    })).json();
    assert.strictEqual(claim.ok, false);

    // Extraer hasta completar fila 0 y verificar que NO auto-canta
    const drawn = new Set();
    while (!row0.every(n => drawn.has(n))) {
      await fetch(base + '/api/host/spin-start', { method: 'POST' });
      const rev = await (await fetch(base + '/api/host/reveal', { method: 'POST' })).json();
      drawn.add(rev.number);
      assert.strictEqual(rev.lineaAwarded, false);
    }

    // Reclamar Línea con marcas -> válido
    claim = await (await fetch(base + '/api/player/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: joinRes.player.id, type: 'linea', cardIndex: 0, marked: row0 })
    })).json();
    assert.strictEqual(claim.ok, true);

    // Extraer hasta completar cartón -> Bingo válido detiene juego
    while (!allNums.every(n => drawn.has(n))) {
      await fetch(base + '/api/host/spin-start', { method: 'POST' });
      const rev = await (await fetch(base + '/api/host/reveal', { method: 'POST' })).json();
      drawn.add(rev.number);
      assert.strictEqual(rev.gameOver, false);
    }

    claim = await (await fetch(base + '/api/player/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: joinRes.player.id, type: 'bingo', cardIndex: 0, marked: allNums })
    })).json();
    assert.strictEqual(claim.ok, true);

    const blockedSpin = await fetch(base + '/api/host/spin-start', { method: 'POST' });
    assert.strictEqual(blockedSpin.status, 409);

    // Reiniciar partida -> Ronda 2 + nuevos cartones
    const rst = await (await fetch(base + '/api/host/reset', { method: 'POST' })).json();
    assert.strictEqual(rst.round, 2);
    const me = await (await fetch(base + '/api/player/me?playerId=' + joinRes.player.id)).json();
    assert.notStrictEqual(me.player.cards[0].id, oldCardId);

    // Eliminar jugador
    const rm = await (await fetch(base + '/api/host/remove-player', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: joinRes.player.id })
    })).json();
    assert.strictEqual(rm.players.length, 0);

    console.log('✓ Flujo E2E completo (React dist + API + Línea/Bingo + Rondas) OK');
    srv.kill();
    process.exit(0);
  } catch (err) {
    console.error(err);
    srv.kill();
    process.exit(1);
  }
});
