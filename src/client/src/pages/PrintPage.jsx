import { useCallback, useEffect, useState } from 'react';
import '../styles/print.css';

export function PrintPage() {
  const [stripsCount, setStripsCount] = useState(2);
  const [strips, setStrips] = useState([]);

  const loadStrips = useCallback(async count => {
    try {
      const res = await fetch(`/api/print-strip?strips=${count}`);
      const data = await res.json();
      setStrips(data.strips || []);
    } catch (_) {}
  }, []);

  useEffect(() => {
    loadStrips(stripsCount);
  }, [stripsCount, loadStrips]);

  return (
    <div className="print-page">
      <div className="print-toolbar">
        <div>
          <h1>🖨️ Hojas de Cartones (90 Bolas)</h1>
          <p>Cada tira de 6 cartones contiene todos los números del 1 al 90 sin repetir.</p>
        </div>
        <div className="print-actions">
          <select
            value={stripsCount}
            onChange={e => setStripsCount(Number(e.target.value))}
          >
            <option value={1}>1 tira (6 cartones)</option>
            <option value={2}>2 tiras (12 cartones)</option>
            <option value={3}>3 tiras (18 cartones)</option>
            <option value={4}>4 tiras (24 cartones)</option>
          </select>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => loadStrips(stripsCount)}
          >
            🔄 Generar otras
          </button>
          <button className="btn btn-gold" type="button" onClick={() => window.print()}>
            🖨️ Imprimir / PDF
          </button>
        </div>
      </div>

      <div className="sheets-wrap">
        {strips.map((strip, sIdx) => (
          <section key={sIdx} className="sheet">
            {strip.map((grid, cIdx) => (
              <article key={cIdx} className="print-card">
                <div className="print-card-head">
                  <span>🎄 Bingo de Nochebuena</span>
                  <span>
                    Serie {sIdx + 1} · Cartón {cIdx + 1}
                  </span>
                </div>
                <div className="print-grid">
                  {grid.flatMap((row, rIdx) =>
                    row.map((val, colIdx) => (
                      <div
                        key={`${rIdx}-${colIdx}`}
                        className={`print-cell ${val === null ? 'blank' : ''}`}
                      >
                        {val ?? ''}
                      </div>
                    ))
                  )}
                </div>
              </article>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
