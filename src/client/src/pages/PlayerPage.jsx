import { useCallback, useEffect, useRef, useState } from 'react';
import '../styles/player.css';
import { numeroEnPalabras, getBallPalette } from '../utils/bingoWords.js';
import { audio } from '../utils/audio.js';
import { useBingoSSE } from '../hooks/useBingoSSE.js';
import { BingoTicket } from '../components/BingoTicket.jsx';

const STORAGE_PLAYER_ID = 'bingo_nb_player_id_v2';
const STORAGE_PLAYER_NAME = 'bingo_nb_player_name_v2';
const STORAGE_MARKS = 'bingo_nb_marks_v2';
const STORAGE_ROUND = 'bingo_nb_round_v2';
const STORAGE_SOUND = 'bingo_nb_player_sound_v2';

function loadInitialMarks() {
  try {
    const arr = JSON.parse(localStorage.getItem(STORAGE_MARKS) || '[]');
    if (Array.isArray(arr)) return new Set(arr);
  } catch (_) {}
  return new Set();
}

export function PlayerPage({ onCelebrate }) {
  const [player, setPlayer] = useState(null);
  const [nameInput, setNameInput] = useState(() => localStorage.getItem(STORAGE_PLAYER_NAME) || '');
  const [joinCount, setJoinCount] = useState(2);

  const [gameState, setGameState] = useState({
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

  const [connected, setConnected] = useState(true);
  const [markedNumbers, setMarkedNumbers] = useState(loadInitialMarks);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    const s = localStorage.getItem(STORAGE_SOUND) !== '0';
    audio.soundEnabled = s;
    return s;
  });
  const [popKey, setPopKey] = useState(0);
  const [isClaimPending, setIsClaimPending] = useState(false);

  const [cardsModalOpen, setCardsModalOpen] = useState(false);
  const [modalCount, setModalCount] = useState(2);

  const [newRoundOpen, setNewRoundOpen] = useState(false);
  const [newRoundCount, setNewRoundCount] = useState(2);

  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(null);
  const lastSeenRoundRef = useRef(Number(localStorage.getItem(STORAGE_ROUND) || '1'));
  const playerRef = useRef(player);
  playerRef.current = player;

  const showToast = useCallback(msg => {
    setToast(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2600);
  }, []);

  const persistMarks = useCallback(nextSet => {
    try {
      localStorage.setItem(STORAGE_MARKS, JSON.stringify([...nextSet]));
    } catch (_) {}
  }, []);

  const setSeenRound = useCallback(r => {
    lastSeenRoundRef.current = r;
    try {
      localStorage.setItem(STORAGE_ROUND, String(r));
    } catch (_) {}
  }, []);

  const openNewRoundPrompt = useCallback((roundNum, cardLen) => {
    setNewRoundCount(cardLen || 2);
    setNewRoundOpen(true);
  }, []);

  const joinGame = useCallback(async (cleanName, cardCount, silent = false) => {
    const storedId = localStorage.getItem(STORAGE_PLAYER_ID) || undefined;
    try {
      const res = await fetch('/api/player/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: storedId, name: cleanName, cardCount })
      });
      const data = await res.json();
      if (!res.ok) {
        if (!silent) showToast(data.error || 'No se pudo entrar');
        return false;
      }

      setPlayer(data.player);
      localStorage.setItem(STORAGE_PLAYER_ID, data.player.id);
      localStorage.setItem(STORAGE_PLAYER_NAME, data.player.name);

      if (data.state) {
        setGameState(data.state);
        const serverRound = data.state.round || 1;
        if (serverRound !== lastSeenRoundRef.current) {
          const empty = new Set();
          setMarkedNumbers(empty);
          persistMarks(empty);
          setSeenRound(serverRound);
          if (serverRound > 1 && !silent) {
            openNewRoundPrompt(serverRound, data.player.cards.length);
          }
        }
      }
      return true;
    } catch (_) {
      if (!silent) showToast('Error de conexión con la mesa');
      return false;
    }
  }, [showToast, persistMarks, setSeenRound, openNewRoundPrompt]);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_PLAYER_NAME);
    if (saved) {
      joinGame(saved, 2, true);
    }
    const unlockAudio = () => audio.ensureCtx();
    document.body.addEventListener('touchstart', unlockAudio, { once: true, passive: true });
    return () => document.body.removeEventListener('touchstart', unlockAudio);
  }, [joinGame]);

  const syncFromServer = useCallback(async () => {
    const curPlayer = playerRef.current;
    if (!curPlayer) return;
    try {
      const res = await fetch(`/api/player/me?playerId=${encodeURIComponent(curPlayer.id)}`);
      if (res.status === 404) {
        const ok = await joinGame(curPlayer.name, curPlayer.cards.length || 2, true);
        if (ok) {
          const empty = new Set();
          setMarkedNumbers(empty);
          persistMarks(empty);
          openNewRoundPrompt(1, curPlayer.cards.length);
        }
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setPlayer(data.player);
      setGameState(data.state);
      const serverRound = data.state.round || 1;
      if (serverRound !== lastSeenRoundRef.current) {
        const empty = new Set();
        setMarkedNumbers(empty);
        persistMarks(empty);
        setSeenRound(serverRound);
        openNewRoundPrompt(serverRound, data.player.cards.length);
      }
    } catch (_) {}
  }, [joinGame, persistMarks, setSeenRound, openNewRoundPrompt]);

  const handleRoundAdvance = useCallback(async nextRound => {
    const curPlayer = playerRef.current;
    if (!curPlayer) return;
    const empty = new Set();
    setMarkedNumbers(empty);
    persistMarks(empty);
    setSeenRound(nextRound);
    await syncFromServer();
    openNewRoundPrompt(nextRound, curPlayer.cards.length);
  }, [persistMarks, setSeenRound, syncFromServer, openNewRoundPrompt]);

  useBingoSSE(
    {
      onConnectionChange: setConnected,
      onInit: async data => {
        setGameState(data);
        const curPlayer = playerRef.current;
        if (curPlayer && Array.isArray(data.players) && !data.players.some(p => p.id === curPlayer.id)) {
          await syncFromServer();
          return;
        }
        const serverRound = data.round || 1;
        if (curPlayer && serverRound !== lastSeenRoundRef.current) {
          await handleRoundAdvance(serverRound);
        }
      },
      onPlayersUpdate: data => {
        setGameState(prev => ({ ...prev, players: data.players || [] }));
      },
      onSpinStart: () => {
        setGameState(prev => ({ ...prev, isSpinning: true }));
      },
      onBallDrawn: data => {
        setGameState(data);
        audio.playRevealChime();
        setPopKey(k => k + 1);
      },
      onStateSync: data => setGameState(data),
      onGameReset: async data => {
        setGameState(data);
        await handleRoundAdvance(data.round || lastSeenRoundRef.current + 1);
      },
      onClaimVerified: ({ claim, state: nextState }) => {
        setGameState(nextState);
        const isBingo = claim.type === 'bingo';
        const cardTxt = claim.cardIndex ? ` · Cartón #${claim.cardIndex}` : '';
        const msg = isBingo
          ? `🏆 ¡¡BINGO de ${claim.playerName}${cardTxt}!! 🎄`
          : `✨ ¡¡LÍNEA de ${claim.playerName}${cardTxt}!! ✨`;
        audio.playFanfare(isBingo);
        onCelebrate?.(msg, isBingo);
      },
      onGameOver: ({ state: nextState }) => {
        setGameState(nextState);
      }
    },
    syncFromServer
  );

  function toggleNumber(val) {
    if (gameState.gameOver) return;
    audio.ensureCtx();
    setMarkedNumbers(prev => {
      const next = new Set(prev);
      if (next.has(val)) {
        next.delete(val);
      } else {
        next.add(val);
        audio.playTap();
      }
      persistMarks(next);
      return next;
    });
  }

  async function submitClaim(type, cardIndex) {
    if (!player || isClaimPending) return;
    audio.ensureCtx();
    setIsClaimPending(true);
    try {
      const res = await fetch('/api/player/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId: player.id,
          type,
          cardIndex,
          marked: [...markedNumbers]
        })
      });
      const data = await res.json();
      if (!data.ok) {
        showToast(data.message || data.error || 'Todavía no es válido');
      } else {
        showToast(type === 'linea' ? '✨ ¡¡Línea válida!!' : '🏆 ¡¡Bingo válido!!');
      }
    } catch (_) {
      showToast('Error de conexión con la mesa');
    } finally {
      setIsClaimPending(false);
    }
  }

  async function handleRegenerateCards(count, closeModal) {
    if (!player) return;
    closeModal();
    try {
      const res = await fetch('/api/player/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: player.id, count })
      });
      const data = await res.json();
      if (res.ok && data.player) {
        setPlayer(data.player);
        const empty = new Set();
        setMarkedNumbers(empty);
        persistMarks(empty);
        showToast(`🎫 ${data.player.cards.length} ${data.player.cards.length === 1 ? 'cartón nuevo' : 'cartones nuevos'}`);
      } else {
        showToast(data.error || 'No se pudieron regenerar los cartones');
      }
    } catch (_) {
      showToast('No se pudieron regenerar los cartones');
    }
  }

  const totalDrawn = gameState.drawnHistory.length;
  const latest = totalDrawn > 0 ? gameState.drawnHistory[totalDrawn - 1] : null;
  const latestPalette = latest !== null ? getBallPalette(latest) : null;
  const lockCards = totalDrawn > 0 && !gameState.gameOver;
  const lineaClaim = gameState.claims.find(c => c.type === 'linea');
  const winnerNames = (gameState.winners || [])
    .map(w => (w.cardIndex ? `${w.playerName} (Cartón #${w.cardIndex})` : w.playerName))
    .join(' · ');
  const iWon = player && (gameState.winners || []).some(w => w.playerId === player.id);

  return (
    <>
      <div className={`toast ${toast ? 'show' : ''}`}>{toast}</div>

      {cardsModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={e => {
            if (e.target === e.currentTarget) setCardsModalOpen(false);
          }}
        >
          <div className="modal-card">
            <h3>🎫 Nuevos cartones virtuales</h3>
            <p>Elige cuántos cartones quieres para jugar. Se generarán números nuevos al azar (sin repetirse entre tus cartones).</p>
            <div className="count-picker">
              {[1, 2, 3].map(c => (
                <button
                  key={c}
                  type="button"
                  className={`count-opt ${modalCount === c ? 'active' : ''}`}
                  onClick={() => setModalCount(c)}
                >
                  {c} {c === 1 ? 'Cartón' : 'Cartones'}
                </button>
              ))}
            </div>
            <div className="modal-actions">
              <button className="btn btn-secondary" type="button" onClick={() => setCardsModalOpen(false)}>
                Cancelar
              </button>
              <button
                className="btn btn-gold"
                type="button"
                onClick={() => handleRegenerateCards(modalCount, () => setCardsModalOpen(false))}
              >
                Generar nuevos
              </button>
            </div>
          </div>
        </div>
      )}

      {newRoundOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card new-round-card">
            <div className="new-round-icon">🔄</div>
            <h3>¡Nueva partida iniciada! (Ronda #{gameState.round || 1})</h3>
            <p>
              El anfitrión ha reiniciado el juego. Se han borrado tus fichas anteriores y tienes cartones nuevos listos para jugar.
            </p>
            <div className="field-group">
              <label>Si quieres, cambia cuántos cartones usar ahora:</label>
              <div className="count-picker">
                {[1, 2, 3].map(c => (
                  <button
                    key={c}
                    type="button"
                    className={`count-opt ${newRoundCount === c ? 'active' : ''}`}
                    onClick={() => setNewRoundCount(c)}
                  >
                    {c} {c === 1 ? 'Cartón' : 'Cartones'}
                  </button>
                ))}
              </div>
            </div>
            <div className="modal-actions" style={{ justifyContent: 'stretch' }}>
              <button
                className="btn btn-gold"
                style={{ width: '100%' }}
                type="button"
                onClick={() => {
                  audio.ensureCtx();
                  if (player && newRoundCount !== player.cards.length) {
                    handleRegenerateCards(newRoundCount, () => setNewRoundOpen(false));
                  } else {
                    setNewRoundOpen(false);
                  }
                }}
              >
                🎄 ¡Listo, a jugar!
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="player-app">
        {!player ? (
          <section className="panel join-card">
            <div className="join-hero">
              <div className="join-badge">90</div>
              <div>
                <h1>Bingo de Nochebuena</h1>
                <p>Elige tu nickname para recibir tus cartones virtuales</p>
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="playerNameInput">Tu nickname (apodo)</label>
              <input
                id="playerNameInput"
                className="text-input"
                type="text"
                maxLength={20}
                placeholder="Ej: Abuela, Carlos, Lucía..."
                value={nameInput}
                onChange={e => setNameInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    audio.ensureCtx();
                    const clean = nameInput.trim();
                    if (clean.length < 2) showToast('Escribe un nickname de al menos 2 letras');
                    else joinGame(clean, joinCount);
                  }
                }}
              />
            </div>

            <div className="field-group">
              <label>¿Cuántos cartones quieres?</label>
              <div className="count-picker">
                {[1, 2, 3].map(c => (
                  <button
                    key={c}
                    type="button"
                    className={`count-opt ${joinCount === c ? 'active' : ''}`}
                    onClick={() => setJoinCount(c)}
                  >
                    {c} {c === 1 ? 'Cartón' : 'Cartones'}
                  </button>
                ))}
              </div>
            </div>

            <button
              className="btn btn-gold"
              type="button"
              onClick={() => {
                audio.ensureCtx();
                const clean = nameInput.trim();
                if (clean.length < 2) showToast('Escribe un nickname de al menos 2 letras');
                else joinGame(clean, joinCount);
              }}
            >
              🎄 Entrar a la partida
            </button>
          </section>
        ) : (
          <>
            <header className="panel player-header">
              <div className="player-top-row">
                <div className="player-identity">
                  <span className={`conn-dot ${connected ? '' : 'offline'}`} />
                  <span className="player-name-text">{player.name}</span>
                </div>
                <div className="player-top-pills">
                  <span className="stat-pill">Ronda #{gameState.round || 1}</span>
                  <span className="stat-pill">
                    Bolas: <strong>{totalDrawn}</strong>/90
                  </span>
                </div>
              </div>

              <div className="player-toolbar">
                <button
                  className={`toggle-btn ${soundEnabled ? 'active' : ''}`}
                  type="button"
                  onClick={() => {
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    audio.soundEnabled = next;
                    localStorage.setItem(STORAGE_SOUND, next ? '1' : '0');
                    if (next) audio.ensureCtx();
                  }}
                >
                  {soundEnabled ? '🔊 Sonido' : '🔇 Silencio'}
                </button>
                <button
                  className="toggle-btn"
                  type="button"
                  disabled={lockCards}
                  style={{ opacity: lockCards ? 0.45 : 1 }}
                  onClick={() => {
                    setModalCount(player.cards.length);
                    setCardsModalOpen(true);
                  }}
                >
                  🎫 Cambiar cartones
                </button>
                <button
                  className="toggle-btn"
                  type="button"
                  onClick={() => {
                    setNameInput(player.name);
                    setJoinCount(player.cards.length);
                    setPlayer(null);
                  }}
                >
                  👤 Nickname
                </button>
              </div>
            </header>

            {gameState.gameOver && winnerNames && (
              <div className="gameover-box">
                {iWon ? (
                  <>
                    <strong>🏆 ¡¡HAS CANTADO BINGO, {player.name.toUpperCase()}!! 🎉</strong>
                    <span>El juego se ha detenido. Esperando que el anfitrión inicie una nueva partida...</span>
                  </>
                ) : (
                  <>
                    <strong>🏆 ¡BINGO DE {winnerNames}!</strong>
                    <span>Partida finalizada. Esperando nueva partida del anfitrión...</span>
                  </>
                )}
              </div>
            )}

            <section className="panel live-ball-bar">
              <div
                key={popKey}
                className={`live-ball-circle ${popKey > 0 ? 'pop' : ''}`}
                style={
                  latestPalette
                    ? {
                        background: `radial-gradient(circle at 32% 28%, ${latestPalette.light} 0%, ${latestPalette.mid} 55%, ${latestPalette.dark} 100%)`
                      }
                    : undefined
                }
              >
                <div className="live-ball-inner">
                  <span>{latest ?? '--'}</span>
                </div>
              </div>

              <div className="live-ball-meta">
                <span className="live-ball-status">
                  {gameState.gameOver
                    ? 'Partida finalizada'
                    : gameState.isSpinning
                      ? 'Girando el bombo...'
                      : latest !== null
                        ? `Último número (${totalDrawn}/90)`
                        : 'Conectado a la mesa'}
                </span>
                <div className="live-ball-words">
                  {gameState.gameOver
                    ? latest !== null
                      ? `Última bola: ${latest} (${numeroEnPalabras(latest)})`
                      : '¡Bingo completado!'
                    : gameState.isSpinning
                      ? '¡Atentos a la pantalla!'
                      : latest !== null
                        ? numeroEnPalabras(latest)
                        : 'Esperando al primer giro del bombo'}
                </div>

                {totalDrawn > 1 && (
                  <div className="live-recent">
                    <span className="live-recent-label">Anteriores:</span>
                    {gameState.drawnHistory
                      .slice(-6, -1)
                      .reverse()
                      .map(n => {
                        const pal = getBallPalette(n);
                        return (
                          <span
                            key={n}
                            className="mini-ball"
                            style={{
                              background: `radial-gradient(circle at 30% 28%, #fff, ${pal.light} 48%, ${pal.mid})`
                            }}
                          >
                            {n}
                          </span>
                        );
                      })}
                  </div>
                )}
              </div>
            </section>

            <div className="table-status-strip">
              <span className="table-chip">
                👥 {gameState.players.length} {gameState.players.length === 1 ? 'jugador' : 'jugadores'} en la mesa
              </span>
              {gameState.lineaAwarded || lineaClaim ? (
                <span className="table-chip linea-taken">
                  {lineaClaim ? `✨ Línea cantada por ${lineaClaim.playerName}` : '✨ Línea ya cantada'}
                </span>
              ) : (
                <span className="table-chip">✨ Línea disponible</span>
              )}
            </div>

            <section className="cards-stack">
              {player.cards.map((card, idx) => (
                <BingoTicket
                  key={card.id || idx}
                  card={card}
                  cardIndex={idx}
                  markedNumbers={markedNumbers}
                  lineaAwarded={gameState.lineaAwarded}
                  gameOver={gameState.gameOver}
                  isClaimPending={isClaimPending}
                  onToggleNumber={toggleNumber}
                  onClaim={submitClaim}
                />
              ))}
            </section>
          </>
        )}
      </main>
    </>
  );
}
