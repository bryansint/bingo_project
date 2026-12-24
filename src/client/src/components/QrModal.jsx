import { useState } from 'react';

export function QrModal({ open, onClose, lanAddresses, selectedIdx, onSelectIdx }) {
  const [mode, setMode] = useState('play');
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const item = lanAddresses[selectedIdx];
  const targetUrl = item
    ? mode === 'host'
      ? item.hostUrl
      : item.playUrl
    : mode === 'host'
      ? window.location.origin
      : `${window.location.origin}/play`;

  const svgMarkup = item ? (mode === 'host' ? item.hostQrSvg : item.qrSvg) : '';

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (_) {}
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qrTitle"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <h3 id="qrTitle">📱 Conectar por Wi-Fi</h3>
        <div className="qr-tabs" role="tablist">
          <button
            type="button"
            className={`qr-tab ${mode === 'play' ? 'active' : ''}`}
            onClick={() => setMode('play')}
          >
            🎫 Jugadores (/play)
          </button>
          <button
            type="button"
            className={`qr-tab ${mode === 'host' ? 'active' : ''}`}
            onClick={() => setMode('host')}
          >
            🎛️ Tu móvil Anfitrión (/)
          </button>
        </div>

        <p>
          {mode === 'host'
            ? 'Abre esta dirección en tu móvil para controlar el bombo y el tablero desde cualquier sitio:'
            : 'Pide a tu familia que escanee este QR o abra el enlace en su móvil (mismo Wi-Fi):'}
        </p>

        {lanAddresses.length > 1 && (
          <select
            className="qr-select"
            aria-label="Elegir red local"
            value={selectedIdx}
            onChange={e => onSelectIdx(Number(e.target.value))}
          >
            {lanAddresses.map((a, idx) => (
              <option key={a.ip + a.name} value={idx}>
                {a.name} — {a.ip}
              </option>
            ))}
          </select>
        )}

        <div
          className="qr-container"
          dangerouslySetInnerHTML={
            svgMarkup ? { __html: svgMarkup } : undefined
          }
        >
          {!svgMarkup ? <span style={{ color: '#333', fontSize: '0.85rem' }}>Generando QR...</span> : null}
        </div>

        <div className="qr-url-box">{targetUrl}</div>

        <p style={{ fontSize: '0.78rem' }}>
          Si un móvil no carga la página, verifica que el Firewall de Windows permita conexiones a Node.js en tu red privada.
        </p>

        <div className="modal-actions">
          <button className="btn btn-secondary" type="button" onClick={handleCopy}>
            {copied ? '✅ ¡Copiado!' : '📋 Copiar enlace'}
          </button>
          <button className="btn btn-gold" type="button" onClick={onClose}>
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}
