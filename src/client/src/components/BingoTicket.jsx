export function BingoTicket({
  card,
  cardIndex,
  markedNumbers,
  lineaAwarded,
  gameOver,
  isClaimPending,
  onToggleNumber,
  onClaim
}) {
  let total = 0;
  let markedHits = 0;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 9; c++) {
      const val = card.grid[r][c];
      if (val !== null) {
        total++;
        if (markedNumbers.has(val)) markedHits++;
      }
    }
  }

  return (
    <article className="bingo-ticket">
      <div className="ticket-head">
        <div className="ticket-title">
          Cartón #{cardIndex + 1} <span className="ticket-progress">{markedHits}/{total}</span>
        </div>
        <div className="ticket-actions">
          {!lineaAwarded && !gameOver && (
            <button
              type="button"
              className="ticket-claim-btn linea"
              disabled={isClaimPending}
              onClick={() => onClaim('linea', cardIndex)}
            >
              ✨ ¡Línea!
            </button>
          )}
          {!gameOver && (
            <button
              type="button"
              className="ticket-claim-btn bingo"
              disabled={isClaimPending}
              onClick={() => onClaim('bingo', cardIndex)}
            >
              🏆 ¡Bingo!
            </button>
          )}
        </div>
      </div>

      <div className="ticket-grid">
        {card.grid.flatMap((row, rIdx) =>
          row.map((val, cIdx) => {
            if (val === null) {
              return <div key={`${rIdx}-${cIdx}`} className="ticket-cell blank" />;
            }
            const isMarked = markedNumbers.has(val);
            return (
              <div
                key={`${rIdx}-${cIdx}`}
                className={`ticket-cell num ${isMarked ? 'marked' : ''}`}
                onClick={() => onToggleNumber(val)}
              >
                {val}
              </div>
            );
          })
        )}
      </div>
    </article>
  );
}
