import { useMemo } from 'react';

export function parseCheckerNumbers(raw) {
  const tokens = raw.trim().split(/[\s,;.\-/]+/).filter(Boolean);
  const nums = [];
  const seen = new Set();
  for (const t of tokens) {
    const n = Number(t);
    if (Number.isInteger(n) && n >= 1 && n <= 90 && !seen.has(n)) {
      seen.add(n);
      nums.push(n);
    }
  }
  return nums;
}

export function CardChecker({ value, onChange, drawnSet }) {
  const nums = useMemo(() => parseCheckerNumbers(value), [value]);
  const hits = nums.filter(n => drawnSet.has(n)).length;

  return (
    <div className="checker-box">
      <div className="checker-title">
        Comprobar cartón de papel
        <span>Números separados por espacio o coma</span>
      </div>
      <div className="checker-input-row">
        <input
          type="text"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder="Ej: 4, 18, 35, 62, 88"
          inputMode="numeric"
        />
        <button
          className="btn btn-secondary"
          type="button"
          style={{ padding: '8px 12px', fontSize: '0.82rem' }}
          onClick={() => onChange('')}
        >
          Limpiar
        </button>
      </div>
      <div className="checker-result">
        {!value.trim() && 'Útil si alguien sigue jugando con cartones físicos de papel.'}
        {value.trim() && nums.length === 0 && 'Escribe números válidos del 1 al 90.'}
        {nums.length > 0 && (
          <>
            {nums.map(n => {
              const ok = drawnSet.has(n);
              return (
                <span key={n} className={`check-badge ${ok ? 'ok' : 'no'}`}>
                  {ok ? '✓ ' : '✗ '}
                  {n}
                </span>
              );
            })}
            <span
              style={{
                marginLeft: 'auto',
                fontWeight: 700,
                color: hits === nums.length ? '#4ade80' : 'var(--gold-bright)'
              }}
            >
              {hits}/{nums.length} aciertos
            </span>
          </>
        )}
      </div>
    </div>
  );
}
