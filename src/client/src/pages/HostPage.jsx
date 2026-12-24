import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '../styles/host.css';
import { numeroEnPalabras, getBallPalette } from '../utils/bingoWords.js';
import { audio } from '../utils/audio.js';
import { useBingoSSE } from '../hooks/useBingoSSE.js';
import { BingoDrum3D } from '../components/BingoDrum3D.jsx';
import { Board90 } from '../components/Board90.jsx';
import { CardChecker, parseCheckerNumbers } from '../components/CardChecker.jsx';
import { QrModal } from '../components/QrModal.jsx';

function getRemaining(history) {
  const set = new Set(history);
  const rem = [];
  for (let i = 1; i <= 90; i++) {
    if (!set.has(i)) rem.push(i);
  }
  return rem;
}

export function HostPage({ onCelebrate }) {
  const drumRef = useRef(null);
  const isLocalSpinOwnerRef = useRef(false);
  const autoTimerRef = useRef(null);

  const [state, setState] = useState({
    round: 1,
    drawnHistory: [],
    remainingCount: 90,
    isSpinning: false,
    lineaAwarded: false,
    gameOver: false,
    winners: [],
    claims: [],
    players: []
  });

  const [drumPhase, setDrumPhase] = useState('idle'); // 'idle' | 'spinning' | 'remote_spinning'
  const [popKey, setPopKey] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [autoMode, setAutoMode] = useState(false);
  const [autoInterval, setAutoInterval] = useState(8000);
  const [checkerValue, setCheckerValue] = useState('');

  const [lanAddresses, setLanAddresses] = useState([]);
  const [lanPort, setLanPort] = useState(4090);
  const [selectedNetIdx, setSelectedNetIdx] = useState(0);
  const [ipCopied, setIpCopied] = useState(false);

  const [qrOpen, setQrOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [winnerOpen, setWinnerOpen] = useState(false);

  const remainingNumbers = useMemo(() => getRemaining(state.drawnHistory), [state.drawnHistory]);
  const drawnSet = useMemo(() => new Set(state.drawnHistory), [state.drawnHistory]);
  const latestNumber = state.drawnHistory.length > 0 ? state.drawnHistory[state.drawnHistory.length - 1] : null;

  const checkHighlights = useMemo(() => {
    const map = new Map();
    for (const n of parseCheckerNumbers(checkerValue)) {
      map.set(n, drawnSet.has(n));
    }
    return map;
  }, [checkerValue, drawnSet]);

  const loadNetwork = useCallback(async () => {
    try {
      const res = await fetch('/api/network');
      if (!res.ok) return;
      const data = await res.json();
      setLanAddresses(data.addresses || []);
      setLanPort(data.port || 4090);
    } catch (_) {}
  }, []);

  useEffect(() => {
    loadNetwork();
  }, [loadNetwork]);

  const applyServerState = useCallback((next, triggerPop = false) => {
    setState(prev => ({
      round: next.round || prev.round || 1,
      drawnHistory: next.drawnHistory || [],
      remainingCount: typeof next.remainingCount === 'number'
        ? next.remainingCount
        : 90 - (next.drawnHistory ? next.drawnHistory.length : 0),
      isSpinning: Boolean(next.isSpinning),
      lineaAwarded: Boolean(next.lineaAwarded),
      gameOver: Boolean(next.gameOver),
      winners: next.winners || [],
      claims: next.claims || [],
      players: next.players || prev.players
    }));
    if (next.gameOver) {
      setAutoMode(false);
    }
    if (triggerPop) setPopKey(k => k + 1);
  }, []);

  const handleReveal = useCallback(async winner => {
    isLocalSpinOwnerRef.current = false;
    setDrumPhase('idle');
    try {
      const res = await fetch('/api/host/reveal', { method: 'POST' });
      const data = await res.json();
      applyServerState(data, true);
      if (!data.gameOver) {
        audio.playRevealChime();
        audio.speakNumber(winner);
      }
    } catch (err) {
      console.error(err);
    }
  }, [applyServerState]);

  const startSpin = useCallback(async () => {
    if (drumPhase !== 'idle' || state.remainingCount === 0 || state.gameOver) return;
    audio.ensureCtx();
    try {
      isLocalSpinOwnerRef.current = true;
      const res = await fetch('/api/host/spin-start', { method: 'POST' });
      if (!res.ok) {
        isLocalSpinOwnerRef.current = false;
        return;
      }
      const { number } = await res.json();
      setDrumPhase('spinning');
      drumRef.current?.startSpin(number);
    } catch (err) {
      isLocalSpinOwnerRef.current = false;
      console.error(err);
    }
  }, [drumPhase, state.remainingCount, state.gameOver]);

  useEffect(() => {
    if (autoTimerRef.current) {
      clearInterval(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    if (autoMode && !state.gameOver && state.remainingCount > 0) {
      if (drumPhase === 'idle') startSpin();
      autoTimerRef.current = setInterval(() => {
        if (drumPhase === 'idle' && state.remainingCount > 0 && !state.gameOver) {
          startSpin();
        }
      }, autoInterval);
    }
    return () => {
      if (autoTimerRef.current) clearInterval(autoTimerRef.current);
    };
  }, [autoMode, autoInterval, drumPhase, state.gameOver, state.remainingCount, startSpin]);

  useBingoSSE(
    {
      onInit: data => applyServerState(data, false),
      onSpinStart: () => {
        if (!isLocalSpinOwnerRef.current && drumPhase === 'idle') {
          setDrumPhase('remote_spinning');
          drumRef.current?.startRemoteSpin();
        }
      },
      onBallDrawn: data => {
        if (!isLocalSpinOwnerRef.current || drumPhase === 'remote_spinning') {
          drumRef.current?.resetIdle();
          setDrumPhase('idle');
          applyServerState(data, true);
          if (!data.gameOver) audio.playRevealChime();
        }
      },
      onPlayersUpdate: data => {
        setState(prev => ({ ...prev, players: data.players || [] }));
      },
      onStateSync: data => {
        drumRef.current?.resetIdle();
        setDrumPhase('idle');
        applyServerState(data, false);
      },
      onGameReset: data => {
        isLocalSpinOwnerRef.current = false;
        drumRef.current?.resetIdle();
        setDrumPhase('idle');
        setWinnerOpen(false);
        applyServerState(data, false);
      },
      onClaimVerified: ({ claim, state: nextState }) => {
        applyServerState(nextState, false);
        const isBingo = claim.type === 'bingo';
        const cardTxt = claim.cardIndex ? ` · Cartón #${claim.cardIndex}` : '';
        const msg = isBingo
          ? `🏆 ¡¡BINGO de ${claim.playerName}${cardTxt}!! 🎄`
          : `✨ ¡¡LÍNEA de ${claim.playerName}${cardTxt}!! ✨`;
        audio.playFanfare(isBingo);
        onCelebrate?.(msg, isBingo);
      },
      onGameOver: ({ state: nextState }) => {
        applyServerState(nextState, false);
        setAutoMode(false);
        setWinnerOpen(true);
      }
    },
    async () => {
      try {
        const res = await fetch('/api/state');
        if (res.ok) {
          const next = await res.json();
          if (!isLocalSpinOwnerRef.current && drumPhase === 'idle') {
            applyServerState(next, false);
          }
        }
      } catch (_) {}
    }
  );

  useEffect(() => {
    function onKeyDown(e) {
      const tag = document.activeElement?.tagName;
      if (e.code === 'Space' && tag !== 'INPUT' && !qrOpen && !resetOpen && !winnerOpen) {
        e.preventDefault();
        if (drumPhase === 'idle' && !state.gameOver) startSpin();
      } else if (e.code === 'Escape') {
        setQrOpen(false);
        setResetOpen(false);
        setWinnerOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drumPhase, state.gameOver, qrOpen, resetOpen, winnerOpen, startSpin]);

  async function undoLastBall() {
    if (drumPhase !== 'idle' || state.drawnHistory.length === 0) return;
    try {
      const res = await fetch('/api/host/undo', { method: 'POST' });
      if (res.ok) applyServerState(await res.json(), false);
    } catch (_) {}
  }

  async function resetGame() {
    setAutoMode(false);
    drumRef.current?.resetIdle();
    setDrumPhase('idle');
    audio.stopSpeech();
    try {
      const res = await fetch('/api/host/reset', { method: 'POST' });
      if (res.ok) applyServerState(await res.json(), false);
    } catch (_) {}
  }

  async function triggerCelebrate(type) {
    try {
      await fetch('/api/host/celebrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, playerName: 'Mesa' })
      });
    } catch (_) {}
  }

  async function removePlayer(playerId) {
    try {
      const res = await fetch('/api/host/remove-player', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId })
      });
      if (res.ok) applyServerState(await res.json(), false);
    } catch (_) {}
  }

  const primaryLan = lanAddresses[0];
  const primaryHostUrl = primaryLan ? primaryLan.hostUrl : window.location.origin;
  const wifiLabel = primaryLan ? `${primaryLan.ip}:${lanPort}` : window.location.host;

  async function copyHostIp() {
    try {
      await navigator.clipboard.writeText(primaryHostUrl);
      setIpCopied(true);
      setTimeout(() => setIpCopied(false), 1600);
    } catch (_) {
      setQrOpen(true);
    }
  }

  const busy = drumPhase !== 'idle';
  const canSpin = !busy && state.remainingCount > 0 && !state.gameOver;
  const latestPalette = latestNumber !== null ? getBallPalette(latestNumber) : null;
  const winnerNames = state.winners
    .map(w => (w.cardIndex ? `${w.playerName} (Cartón #${w.cardIndex})` : w.playerName))
    .join(' · ');

  return (
    <>
      <QrModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        lanAddresses={lanAddresses}
        selectedIdx={selectedNetIdx}
        onSelectIdx={setSelectedNetIdx}
      />

      {winnerOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={e => {
            if (e.target === e.currentTarget) setWinnerOpen(false);
          }}
        >
          <div className="modal-card winner-modal-card">
            <div className="winner-trophy">🏆</div>
            <h3>¡¡BINGO VERIFICADO!!</h3>
            <p className="winner-names">
              {winnerNames ? `Ganador/a: ${winnerNames}` : '¡Bingo completado!'}
            </p>
            <p>El servidor ha verificado que todos los números del cartón salieron y ha detenido la partida para todos.</p>
            <div className="modal-actions">
              <button className="btn btn-secondary" type="button" onClick={() => setWinnerOpen(false)}>
                Ver tablero
              </button>
              <button
                className="btn btn-gold"
                type="button"
                onClick={() => {
                  setWinnerOpen(false);
                  resetGame();
                }}
              >
                🔄 Empezar nueva partida
              </button>
            </div>
          </div>
        </div>
      )}

      {resetOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={e => {
            if (e.target === e.currentTarget) setResetOpen(false);
          }}
        >
          <div className="modal-card">
            <h3>¿Empezar una partida nueva?</h3>
            <p>Se vaciará el tablero del 1 al 90, volverán las 90 bolas al bombo y se avisará a todos los móviles para que reciban cartones nuevos.</p>
            <div className="modal-actions">
              <button className="btn btn-secondary" type="button" onClick={() => setResetOpen(false)}>
                Cancelar
              </button>
              <button
                className="btn btn-bingo"
                type="button"
                onClick={() => {
                  setResetOpen(false);
                  resetGame();
                }}
              >
                Sí, reiniciar
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="app">
        <header className="host-header">
          <div className="brand">
            <div className="brand-icon">90</div>
            <div>
              <h1>Bingo de Nochebuena</h1>
              <p>Modo Anfitrión · Bombo 3D sincronizado en Wi-Fi</p>
            </div>
          </div>

          <div className="header-controls">
            <button
              className="toggle-btn wifi-pill"
              type="button"
              onClick={copyHostIp}
              title="Pulsa para copiar la dirección Wi-Fi de control"
            >
              {ipCopied ? '✅ IP copiada' : `🌐 ${wifiLabel}`}
            </button>
            <div className="stat-pill">
              Salieron: <strong>{state.drawnHistory.length}</strong> / 90
            </div>
            <div className="stat-pill">
              Jugadores: <strong>{state.players.length}</strong>
            </div>
            <button
              className="btn btn-qr"
              type="button"
              onClick={() => {
                loadNetwork();
                setQrOpen(true);
              }}
            >
              📱 Enlaces / QR
            </button>
            <a href="/print" target="_blank" rel="noreferrer" className="toggle-btn">
              🖨️ Hojas
            </a>
            <button
              className={`toggle-btn ${soundEnabled ? 'active' : ''}`}
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                audio.soundEnabled = next;
              }}
            >
              {soundEnabled ? '🔊 Sonido' : '🔇 Silencio'}
            </button>
            <button
              className={`toggle-btn ${voiceEnabled ? 'active' : ''}`}
              type="button"
              onClick={() => {
                const next = !voiceEnabled;
                setVoiceEnabled(next);
                audio.voiceEnabled = next;
                if (!next) audio.stopSpeech();
              }}
            >
              {voiceEnabled ? '🗣️ Voz' : '🤫 Sin voz'}
            </button>
            <div className="auto-group">
              <button
                className={`toggle-btn ${autoMode ? 'active' : ''}`}
                type="button"
                onClick={() => setAutoMode(m => !m)}
              >
                ⏱️ Auto
              </button>
              <select
                aria-label="Intervalo automático"
                value={autoInterval}
                onChange={e => setAutoInterval(Number(e.target.value))}
              >
                <option value={5000}>5s</option>
                <option value={8000}>8s</option>
                <option value={12000}>12s</option>
              </select>
            </div>
          </div>
        </header>

        <main className="main-grid">
          <section className="panel stage-panel">
            {state.gameOver && state.winners.length > 0 && (
              <div className="host-gameover-banner">
                🏆 Partida finalizada — ¡BINGO de {winnerNames}!
              </div>
            )}

            <BingoDrum3D
              ref={drumRef}
              remainingNumbers={remainingNumbers}
              showHint={!busy && state.drawnHistory.length === 0 && !state.gameOver}
              onClick={() => {
                if (drumPhase === 'idle' && !state.gameOver) startSpin();
              }}
              onClack={intensity => audio.playClack(intensity)}
              onReveal={handleReveal}
            />

            <div className="spotlight-row">
              <div
                key={popKey}
                className={`current-ball-3d ${popKey > 0 ? 'pop' : ''}`}
                style={
                  latestPalette
                    ? {
                        background: `radial-gradient(circle at 32% 28%, ${latestPalette.light} 0%, ${latestPalette.mid} 55%, ${latestPalette.dark} 100%)`
                      }
                    : undefined
                }
              >
                <div className="current-ball-inner">
                  <span className="current-ball-num">{latestNumber ?? '--'}</span>
                </div>
              </div>

              <div className="spotlight-info">
                <span className="spotlight-label">
                  {busy
                    ? 'Girando el bombo...'
                    : latestNumber !== null
                      ? `Bola nº ${state.drawnHistory.length} de 90`
                      : `Ronda #${state.round} · Listo para empezar`}
                </span>
                <div className="spotlight-words">
                  {busy
                    ? 'Mezclando las bolas en 3D'
                    : latestNumber !== null
                      ? numeroEnPalabras(latestNumber)
                      : 'Gira la rueda para sacar la primera bola'}
                </div>
                <div className="spotlight-sub">
                  {busy
                    ? `${state.remainingCount} bolas girando`
                    : latestNumber !== null
                      ? state.remainingCount > 0
                        ? `Quedan ${state.remainingCount} bolas en el bombo`
                        : '¡Han salido las 90 bolas!'
                      : '90 bolas listas dentro del bombo'}
                </div>
              </div>
            </div>

            <div className="controls-bar">
              <button
                className="btn btn-gold btn-spin"
                type="button"
                disabled={!canSpin}
                onClick={startSpin}
              >
                {state.gameOver
                  ? '🏆 ¡Bingo cantado!'
                  : state.remainingCount === 0
                    ? '🏁 Fin (90/90)'
                    : busy
                      ? '🎡 Girando...'
                      : '🎡 Girar Rueda'}
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={drumPhase !== 'spinning'}
                onClick={() => drumRef.current?.stopEarly()}
              >
                ⏹️ Parar
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={busy || state.drawnHistory.length === 0}
                onClick={undoLastBall}
              >
                ↩️ Deshacer
              </button>
            </div>

            <div className="recent-box">
              <span className="recent-label">Últimas bolas:</span>
              <div className="recent-balls">
                {state.drawnHistory.length === 0 ? (
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                    Ninguna todavía
                  </span>
                ) : (
                  state.drawnHistory
                    .slice(-6)
                    .reverse()
                    .map((num, idx) => {
                      const pal = getBallPalette(num);
                      return (
                        <span
                          key={num}
                          className={`mini-ball ${idx === 0 ? 'latest' : ''}`}
                          style={{
                            background: `radial-gradient(circle at 30% 28%, #fff, ${pal.light} 48%, ${pal.mid})`
                          }}
                        >
                          {num}
                        </span>
                      );
                    })
                )}
              </div>
            </div>

            <div className="btn-festive-row">
              <button className="btn btn-linea" type="button" onClick={() => triggerCelebrate('linea')}>
                ✨ ¡Línea!
              </button>
              <button className="btn btn-bingo" type="button" onClick={() => triggerCelebrate('bingo')}>
                🏆 ¡Bingo!
              </button>
              <button className="btn btn-reset" type="button" onClick={() => setResetOpen(true)}>
                🔄 Nueva partida
              </button>
            </div>
          </section>

          <section className="panel board-panel">
            <div className="board-header">
              <h2>Tablero de Control (1 – 90)</h2>
              <div className="legend">
                <span>
                  <i className="legend-dot" style={{ background: '#cf9826' }} />
                  Salió
                </span>
                <span>
                  <i className="legend-dot" style={{ background: '#e53935' }} />
                  Último
                </span>
                <span>
                  <i className="legend-dot" style={{ background: 'rgba(255,255,255,0.14)' }} />
                  Pendiente
                </span>
              </div>
            </div>

            <Board90
              drawnSet={drawnSet}
              latestNumber={latestNumber}
              checkHighlights={checkHighlights}
            />

            <div className="players-box">
              <div className="players-box-head">
                <strong>👥 Jugadores conectados con cartón virtual</strong>
                <a
                  href="/play"
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: 'var(--gold-bright)', fontSize: '0.78rem', textDecoration: 'none' }}
                >
                  Abrir vista jugador ↗
                </a>
              </div>
              <div className="players-list">
                {state.players.length === 0 ? (
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                    Pulsa "Enlaces / QR" para que la familia entre desde su móvil.
                  </span>
                ) : (
                  state.players.map(p => (
                    <span key={p.id} className="player-chip">
                      <strong>{p.name}</strong>
                      <span>
                        {p.cardCount} {p.cardCount === 1 ? 'cartón' : 'cartones'}
                      </span>
                      <button
                        type="button"
                        className="player-remove-btn"
                        title={`Quitar a ${p.name}`}
                        onClick={() => removePlayer(p.id)}
                      >
                        ×
                      </button>
                    </span>
                  ))
                )}
              </div>

              {state.claims.length > 0 && (
                <div className="claims-strip">
                  {state.claims.map(c => (
                    <span key={c.id} className={`claim-pill ${c.type}`}>
                      {c.type === 'linea' ? '✨ Línea' : '🏆 Bingo'}: {c.playerName}
                      {c.cardIndex ? ` (Cartón #${c.cardIndex})` : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <CardChecker value={checkerValue} onChange={setCheckerValue} drawnSet={drawnSet} />
          </section>
        </main>
      </div>

      <div className="mobile-spin-dock">
        <div
          className="dock-ball"
          style={
            latestPalette
              ? {
                  background: `radial-gradient(circle at 32% 28%, ${latestPalette.light} 0%, ${latestPalette.mid} 60%, ${latestPalette.dark} 100%)`,
                  color: '#fff'
                }
              : {
                  background: 'radial-gradient(circle at 32% 28%, #ffffff 0%, #f5f0e1 35%, #d6c598 78%, #8f7742 100%)',
                  color: '#1c1c1c'
                }
          }
        >
          {latestNumber ?? '--'}
        </div>
        <button
          className="btn btn-gold dock-spin-btn"
          type="button"
          disabled={!canSpin}
          onClick={startSpin}
        >
          {state.gameOver
            ? '🏆 ¡Bingo!'
            : state.remainingCount === 0
              ? '🏁 Fin'
              : busy
                ? '🎡 Girando...'
                : '🎡 Girar Rueda'}
        </button>
        <button
          className="btn btn-secondary dock-stop-btn"
          type="button"
          disabled={drumPhase !== 'spinning'}
          onClick={() => drumRef.current?.stopEarly()}
        >
          ⏹️
        </button>
      </div>
    </>
  );
}
