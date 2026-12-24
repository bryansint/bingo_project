import { useEffect, useRef } from 'react';

/**
 * Conecta con /api/events mediante Server-Sent Events y re-sincroniza al despertar el móvil.
 */
export function useBingoSSE(handlers, onWakeSync) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const wakeRef = useRef(onWakeSync);
  wakeRef.current = onWakeSync;

  useEffect(() => {
    let es = null;

    function connect() {
      if (es) es.close();
      es = new EventSource('/api/events');

      es.onopen = () => handlersRef.current.onConnectionChange?.(true);
      es.onerror = () => handlersRef.current.onConnectionChange?.(false);

      const bind = (eventName, cbName) => {
        es.addEventListener(eventName, e => {
          try {
            const payload = JSON.parse(e.data);
            handlersRef.current[cbName]?.(payload);
          } catch (_) {}
        });
      };

      bind('init', 'onInit');
      bind('spin_start', 'onSpinStart');
      bind('ball_drawn', 'onBallDrawn');
      bind('players_update', 'onPlayersUpdate');
      bind('state_sync', 'onStateSync');
      bind('game_reset', 'onGameReset');
      bind('claim_verified', 'onClaimVerified');
      bind('game_over', 'onGameOver');
    }

    connect();

    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        if (!es || es.readyState === EventSource.CLOSED) {
          connect();
        }
        wakeRef.current?.();
      }
    }

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (es) es.close();
    };
  }, []);
}
