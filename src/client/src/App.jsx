import { useRef } from 'react';
import { FestiveOverlays } from './components/FestiveOverlays.jsx';
import { HostPage } from './pages/HostPage.jsx';
import { PlayerPage } from './pages/PlayerPage.jsx';
import { PrintPage } from './pages/PrintPage.jsx';

export function App() {
  const overlaysRef = useRef(null);
  const path = window.location.pathname.toLowerCase();

  const celebrate = (message, isBingo) => {
    overlaysRef.current?.celebrate(message, isBingo);
  };

  if (path === '/print' || path === '/imprimir') {
    return <PrintPage />;
  }

  const isPlayer = path === '/play' || path === '/jugar';

  return (
    <>
      <FestiveOverlays ref={overlaysRef} />
      {isPlayer ? (
        <PlayerPage onCelebrate={celebrate} />
      ) : (
        <HostPage onCelebrate={celebrate} />
      )}
    </>
  );
}
