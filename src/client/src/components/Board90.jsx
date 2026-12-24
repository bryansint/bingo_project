const NUMBERS_1_90 = Array.from({ length: 90 }, (_, i) => i + 1);

export function Board90({ drawnSet, latestNumber, checkHighlights }) {
  return (
    <div className="board-grid" aria-label="Tablero de bingo del 1 al 90">
      {NUMBERS_1_90.map(num => {
        const isDrawn = drawnSet.has(num);
        const isLatest = num === latestNumber;
        const hitStatus = checkHighlights.get(num);
        const cls = [
          'cell',
          isDrawn ? 'drawn' : '',
          isLatest ? 'latest' : '',
          hitStatus === true ? 'check-hit' : '',
          hitStatus === false ? 'check-miss' : ''
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <div key={num} className={cls}>
            {num}
          </div>
        );
      })}
    </div>
  );
}
