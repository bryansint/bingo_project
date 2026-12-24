'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const { generateStrip } = require('./bingoEngine');
const { generateQRSVG } = require('./qrGenerator');
const { getLanAddresses, openBrowser } = require('./network');
const { GameStore } = require('./gameStore');

const INITIAL_PORT = Number(process.env.PORT) || 4090;
let activePort = INITIAL_PORT;

const ROOT_DIR = path.resolve(__dirname, '../..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const store = new GameStore();

function sendJSON(res, statusCode, obj) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj));
}

function readJSONBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 1024 * 64) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, filePath) {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(DIST_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(resolved, (err, content) => {
    if (err) {
      // Fallback SPA a dist/index.html para rutas React (/, /play, /print)
      const spaIndex = path.join(DIST_DIR, 'index.html');
      if (err.code === 'ENOENT' && resolved !== spaIndex) {
        return fs.readFile(spaIndex, (spaErr, spaHtml) => {
          if (spaErr) {
            res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
            return res.end('Falta compilar el frontend React. Ejecuta: npm run build');
          }
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          return res.end(spaHtml);
        });
      }
      res.writeHead(err.code === 'ENOENT' ? 503 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Falta compilar el frontend React. Ejecuta: npm run build');
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=31536000, immutable'
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = reqUrl.pathname;

  try {
    // SSE en tiempo real
    if (req.method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      store.addSseClient(res);

      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch (_) {}
      }, 20000);

      req.on('close', () => {
        clearInterval(keepAlive);
        store.removeSseClient(res);
      });
      return;
    }

    // Consultas de estado, red, QR e impresión
    if (req.method === 'GET' && pathname === '/api/state') {
      return sendJSON(res, 200, store.getPublicState());
    }
    if (req.method === 'GET' && pathname === '/api/network') {
      return sendJSON(res, 200, { port: activePort, addresses: getLanAddresses(activePort) });
    }
    if (req.method === 'GET' && pathname === '/api/qr') {
      const target = reqUrl.searchParams.get('url') || '';
      if (!target) {
        res.writeHead(400);
        return res.end('Missing url');
      }
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(generateQRSVG(target, 3));
    }
    if (req.method === 'GET' && pathname === '/api/print-strip') {
      const count = Math.max(1, Math.min(8, Number(reqUrl.searchParams.get('strips')) || 2));
      const strips = Array.from({ length: count }, () => generateStrip());
      return sendJSON(res, 200, { strips });
    }

    // Acciones del Anfitrión
    if (req.method === 'POST' && pathname === '/api/host/spin-start') {
      const out = store.spinStart();
      return sendJSON(res, out.status, out.body);
    }
    if (req.method === 'POST' && pathname === '/api/host/reveal') {
      const out = store.reveal();
      return sendJSON(res, out.status, out.body);
    }
    if (req.method === 'POST' && pathname === '/api/host/undo') {
      const out = store.undo();
      return sendJSON(res, out.status, out.body);
    }
    if (req.method === 'POST' && pathname === '/api/host/reset') {
      const out = store.reset();
      return sendJSON(res, out.status, out.body);
    }
    if (req.method === 'POST' && pathname === '/api/host/celebrate') {
      const body = await readJSONBody(req);
      const out = store.celebrateHost(body.type, body.playerName);
      return sendJSON(res, out.status, out.body);
    }
    if (req.method === 'POST' && pathname === '/api/host/remove-player') {
      const body = await readJSONBody(req);
      const out = store.removePlayer(body.playerId);
      return sendJSON(res, out.status, out.body);
    }

    // Acciones del Jugador
    if (req.method === 'GET' && pathname === '/api/player/me') {
      const out = store.getPlayer(reqUrl.searchParams.get('playerId') || '');
      return sendJSON(res, out.status, out.body);
    }
    if (req.method === 'POST' && pathname === '/api/player/join') {
      const body = await readJSONBody(req);
      const out = store.joinPlayer(body);
      return sendJSON(res, out.status, out.body);
    }
    if (req.method === 'POST' && pathname === '/api/player/cards') {
      const body = await readJSONBody(req);
      const out = store.regeneratePlayerCards(body.playerId, body.count);
      return sendJSON(res, out.status, out.body);
    }
    if (req.method === 'POST' && pathname === '/api/player/claim') {
      const body = await readJSONBody(req);
      const out = store.claimPlayer(body);
      return sendJSON(res, out.status, out.body);
    }

    // Servir bundle React compilado (dist/) y SPA fallback
    if (req.method === 'GET') {
      const rel = pathname === '/' || pathname === '/play' || pathname === '/jugar' || pathname === '/print' || pathname === '/imprimir'
        ? 'index.html'
        : pathname.replace(/^\/+/, '');
      return serveStaticFile(res, path.join(DIST_DIR, rel));
    }

    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    console.error('Error en petición:', err);
    sendJSON(res, 500, { error: 'Error interno del servidor' });
  }
});

server.on('error', err => {
  if ((err.code === 'EADDRINUSE' || err.code === 'EACCES') && activePort < INITIAL_PORT + 25) {
    console.warn(`⚠️ El puerto ${activePort} no está disponible, probando con ${activePort + 1}...`);
    activePort++;
    server.listen(activePort, '0.0.0.0');
    return;
  }
  console.error('Error del servidor:', err);
  process.exit(1);
});

server.listen(activePort, '0.0.0.0', () => {
  const lans = getLanAddresses(activePort);
  const primary = lans.find(a => a.score > 0) || lans[0] || null;
  const primaryHostUrl = primary ? primary.hostUrl : `http://localhost:${activePort}`;

  console.log('\n======================================================');
  console.log('  🎄 BINGO DE NOCHEBUENA (REACT) — SERVIDOR LISTO 🎄');
  console.log('======================================================');
  console.log(`  🎛️ Control Anfitrión (PC o tu móvil): ${primaryHostUrl}`);
  if (primary) {
    console.log(`  🎫 Cartones Jugadores (familia):     ${primary.playUrl}`);
  }
  if (lans.length > 1) {
    console.log('\n  Otras interfaces de red detectadas:');
    lans.forEach((a, idx) => {
      console.log(`   ${idx === 0 ? '★' : '-'} [${a.name}] ${a.hostUrl}  |  ${a.playUrl}`);
    });
  }
  console.log('\n  Si un móvil no conecta, revisa que el Firewall de');
  console.log(`  Windows permita Node.js en red privada (puerto ${activePort}).`);
  console.log('======================================================\n');

  if (process.argv.includes('--open')) {
    openBrowser(primaryHostUrl);
  }
});
