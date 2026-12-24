'use strict';

const crypto = require('crypto');
const { generateCards, evaluateCard, randomInt } = require('./bingoEngine');

class GameStore {
  constructor() {
    this.sseClients = new Set();
    this.game = {
      round: 1,
      drawnHistory: [],
      remaining: Array.from({ length: 90 }, (_, i) => i + 1),
      isSpinning: false,
      spinStartedAt: 0,
      pendingNumber: null,
      lineaAwarded: false,
      gameOver: false,
      winners: [],
      claims: [],
      players: new Map()
    };
  }

  getPublicState() {
    return {
      round: this.game.round,
      drawnHistory: this.game.drawnHistory,
      remainingCount: this.game.remaining.length,
      isSpinning: this.game.isSpinning,
      lineaAwarded: this.game.lineaAwarded,
      gameOver: this.game.gameOver,
      winners: this.game.winners,
      claims: this.game.claims,
      players: Array.from(this.game.players.values()).map(p => ({
        id: p.id,
        name: p.name,
        cardCount: p.cards.length
      }))
    };
  }

  addSseClient(res) {
    res.write(`event: init\ndata: ${JSON.stringify(this.getPublicState())}\n\n`);
    this.sseClients.add(res);
  }

  removeSseClient(res) {
    this.sseClients.delete(res);
  }

  broadcast(eventName, payload) {
    const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of this.sseClients) {
      try {
        res.write(data);
      } catch (_) {
        this.sseClients.delete(res);
      }
    }
  }

  spinStart() {
    if (this.game.gameOver) {
      return { status: 409, body: { error: 'La partida ha terminado: ya hay ganador de Bingo.' } };
    }
    if (this.game.isSpinning && Date.now() - this.game.spinStartedAt < 12000) {
      return { status: 409, body: { error: 'El bombo ya está girando' } };
    }
    if (this.game.remaining.length === 0) {
      return { status: 400, body: { error: 'Ya han salido las 90 bolas' } };
    }
    const idx = randomInt(this.game.remaining.length);
    this.game.pendingNumber = this.game.remaining[idx];
    this.game.isSpinning = true;
    this.game.spinStartedAt = Date.now();
    this.broadcast('spin_start', { remainingCount: this.game.remaining.length });
    return { status: 200, body: { number: this.game.pendingNumber } };
  }

  reveal() {
    if (this.game.pendingNumber === null) {
      this.game.isSpinning = false;
      return { status: 200, body: this.getPublicState() };
    }
    const num = this.game.pendingNumber;
    this.game.pendingNumber = null;
    this.game.isSpinning = false;
    this.game.remaining = this.game.remaining.filter(n => n !== num);
    this.game.drawnHistory.push(num);

    const publicState = this.getPublicState();
    this.broadcast('ball_drawn', { number: num, ...publicState });
    return { status: 200, body: { number: num, ...publicState } };
  }

  undo() {
    if (this.game.isSpinning || this.game.drawnHistory.length === 0) {
      return { status: 400, body: { error: 'No se puede deshacer ahora' } };
    }
    const last = this.game.drawnHistory.pop();
    this.game.remaining.push(last);
    this.game.remaining.sort((a, b) => a - b);

    const drawnSet = new Set(this.game.drawnHistory);
    this.game.claims = this.game.claims.filter(c => {
      if (c.playerId === 'host') return true;
      const p = this.game.players.get(c.playerId);
      if (!p || !c.cardIndex) return false;
      const card = p.cards[c.cardIndex - 1];
      if (!card) return false;
      const res = evaluateCard(card.grid, drawnSet);
      return c.type === 'linea' ? res.hasLinea : res.hasBingo;
    });
    this.game.lineaAwarded = this.game.claims.some(c => c.type === 'linea');
    this.game.winners = this.game.claims.filter(c => c.type === 'bingo');
    this.game.gameOver = this.game.winners.length > 0;

    this.broadcast('state_sync', this.getPublicState());
    return { status: 200, body: { undone: last, ...this.getPublicState() } };
  }

  reset() {
    this.game.round++;
    this.game.drawnHistory = [];
    this.game.remaining = Array.from({ length: 90 }, (_, i) => i + 1);
    this.game.isSpinning = false;
    this.game.spinStartedAt = 0;
    this.game.pendingNumber = null;
    this.game.lineaAwarded = false;
    this.game.gameOver = false;
    this.game.winners = [];
    this.game.claims = [];
    for (const player of this.game.players.values()) {
      player.cards = generateCards(player.cards.length || 2);
      player.updatedAt = Date.now();
    }
    const state = this.getPublicState();
    this.broadcast('game_reset', state);
    return { status: 200, body: state };
  }

  celebrateHost(type, playerName) {
    const cleanType = type === 'linea' ? 'linea' : 'bingo';
    const cleanName = String(playerName || 'Mesa').slice(0, 32);
    const claim = {
      id: crypto.randomBytes(4).toString('hex'),
      type: cleanType,
      auto: false,
      playerId: 'host',
      playerName: cleanName,
      cardIndex: null,
      timestamp: Date.now()
    };
    this.game.claims.push(claim);
    if (cleanType === 'linea') this.game.lineaAwarded = true;
    if (cleanType === 'bingo') {
      this.game.gameOver = true;
      this.game.winners.push(claim);
    }
    const publicState = this.getPublicState();
    this.broadcast('claim_verified', { claim, state: publicState });
    if (cleanType === 'bingo') {
      this.broadcast('game_over', { winners: this.game.winners, state: publicState });
    }
    return { status: 200, body: { ok: true, claim } };
  }

  removePlayer(playerId) {
    if (playerId && this.game.players.delete(playerId)) {
      this.broadcast('players_update', { players: this.getPublicState().players });
    }
    return { status: 200, body: this.getPublicState() };
  }

  getPlayer(playerId) {
    const player = this.game.players.get(playerId);
    if (!player) return { status: 404, body: { error: 'Jugador no encontrado' } };
    return { status: 200, body: { player, state: this.getPublicState() } };
  }

  joinPlayer({ playerId, name, cardCount }) {
    const cleanName = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 20);
    if (cleanName.length < 2) {
      return { status: 400, body: { error: 'El nickname debe tener al menos 2 caracteres.' } };
    }
    const requestedId = typeof playerId === 'string' && /^[a-f0-9]{8,24}$/.test(playerId)
      ? playerId
      : null;

    const lowerName = cleanName.toLowerCase();
    for (const [id, existing] of this.game.players.entries()) {
      if (id !== requestedId && existing.name.toLowerCase() === lowerName) {
        return { status: 409, body: { error: `El nickname "${cleanName}" ya está ocupado. Elige otro.` } };
      }
    }

    const safeCount = Math.max(1, Math.min(3, Number(cardCount) || 2));
    let player = requestedId ? this.game.players.get(requestedId) : null;
    if (!player) {
      const newId = requestedId || crypto.randomBytes(6).toString('hex');
      player = {
        id: newId,
        name: cleanName,
        cards: generateCards(safeCount),
        updatedAt: Date.now()
      };
      this.game.players.set(newId, player);
    } else {
      player.name = cleanName;
      player.updatedAt = Date.now();
      if (!Array.isArray(player.cards) || player.cards.length === 0) {
        player.cards = generateCards(safeCount);
      }
    }

    this.broadcast('players_update', { players: this.getPublicState().players });
    return { status: 200, body: { player, state: this.getPublicState() } };
  }

  regeneratePlayerCards(playerId, count) {
    const player = this.game.players.get(playerId);
    if (!player) {
      return { status: 404, body: { error: 'Jugador no encontrado. Vuelve a unirte.' } };
    }
    if (this.game.drawnHistory.length > 0 && !this.game.gameOver) {
      return { status: 409, body: { error: 'No puedes cambiar los cartones mientras la partida está en curso.' } };
    }
    const safeCount = Math.max(1, Math.min(3, Number(count) || 2));
    player.cards = generateCards(safeCount);
    player.updatedAt = Date.now();
    this.broadcast('players_update', { players: this.getPublicState().players });
    return { status: 200, body: { player } };
  }

  claimPlayer({ playerId, type, cardIndex, marked }) {
    const player = this.game.players.get(playerId);
    if (!player) return { status: 404, body: { error: 'Jugador no encontrado.' } };
    if (this.game.gameOver) return { status: 200, body: { ok: false, message: 'La partida ya ha terminado.' } };

    const cleanType = type === 'bingo' ? 'bingo' : 'linea';
    if (cleanType === 'linea' && this.game.lineaAwarded) {
      return { status: 200, body: { ok: false, message: 'La línea ya se ha cantado en esta partida. ¡A por el Bingo!' } };
    }

    const idx = Number(cardIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= player.cards.length) {
      return { status: 400, body: { error: 'Cartón no válido.' } };
    }

    const drawnSet = new Set(this.game.drawnHistory);
    const markedSet = Array.isArray(marked)
      ? new Set(marked.filter(n => Number.isInteger(n) && n >= 1 && n <= 90))
      : null;
    const evalRes = evaluateCard(player.cards[idx].grid, drawnSet, markedSet);

    if (cleanType === 'linea') {
      if (markedSet && !evalRes.hasMarkedLinea) {
        return { status: 200, body: { ok: false, message: 'Marca primero con el dedo los 5 números de una fila completa.' } };
      }
      if (!evalRes.hasLinea) {
        return { status: 200, body: { ok: false, message: '¡Falsa alarma! Algún número de esa fila todavía no ha salido.' } };
      }
    } else {
      if (markedSet && !evalRes.hasMarkedBingo) {
        return { status: 200, body: { ok: false, message: 'Marca primero con el dedo los 15 números de ese cartón.' } };
      }
      if (!evalRes.hasBingo) {
        return { status: 200, body: { ok: false, message: `¡Falsa alarma! Faltan ${evalRes.totalNums - evalRes.matchedNums} números por salir en ese cartón.` } };
      }
    }

    const claim = {
      id: crypto.randomBytes(4).toString('hex'),
      type: cleanType,
      auto: false,
      playerId: player.id,
      playerName: player.name,
      cardIndex: idx + 1,
      timestamp: Date.now()
    };
    this.game.claims.push(claim);
    if (cleanType === 'linea') this.game.lineaAwarded = true;
    if (cleanType === 'bingo') {
      this.game.gameOver = true;
      this.game.winners.push(claim);
    }

    const publicState = this.getPublicState();
    this.broadcast('claim_verified', { claim, state: publicState });
    if (cleanType === 'bingo') {
      this.broadcast('game_over', { winners: this.game.winners, state: publicState });
    }
    return { status: 200, body: { ok: true, claim } };
  }
}

module.exports = {
  GameStore
};
