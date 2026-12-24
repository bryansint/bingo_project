'use strict';

const crypto = require('crypto');

const COL_RANGES = [
  [1, 9],
  [10, 19],
  [20, 29],
  [30, 39],
  [40, 49],
  [50, 59],
  [60, 69],
  [70, 79],
  [80, 90]
];

function randomInt(maxExclusive) {
  return crypto.randomInt(0, maxExclusive);
}

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function buildColumnPools() {
  return COL_RANGES.map(([min, max]) => {
    const pool = [];
    for (let n = min; n <= max; n++) pool.push(n);
    return shuffle(pool);
  });
}

function layoutCardFromColumns(colNumbers) {
  const grid = [
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null]
  ];

  const rowCounts = [0, 0, 0];
  const colIndices = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  colIndices.sort((a, b) => colNumbers[b].length - colNumbers[a].length || (randomInt(3) - 1));

  for (const c of colIndices) {
    const nums = colNumbers[c].slice().sort((a, b) => a - b);
    const k = nums.length;
    const rows = [0, 1, 2].sort((r1, r2) => {
      if (rowCounts[r1] !== rowCounts[r2]) return rowCounts[r1] - rowCounts[r2];
      return randomInt(2) === 0 ? -1 : 1;
    });
    const chosenRows = rows.slice(0, k).sort((a, b) => a - b);
    for (let idx = 0; idx < k; idx++) {
      const r = chosenRows[idx];
      grid[r][c] = nums[idx];
      rowCounts[r]++;
    }
  }

  return grid;
}

/**
 * Genera una tira completa de 6 cartones españoles (1..90 repartidos sin repetirse).
 */
function generateStrip() {
  const pools = buildColumnPools();
  const colSizes = pools.map(p => p.length);

  let counts;
  for (let attempt = 0; attempt < 50; attempt++) {
    counts = Array.from({ length: 6 }, () => Array(9).fill(1));
    const cardSums = Array(6).fill(9);
    const colOrder = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    colOrder.sort((a, b) => colSizes[b] - colSizes[a]);

    let ok = true;
    for (const c of colOrder) {
      let extra = colSizes[c] - 6;
      while (extra > 0) {
        const candidates = [0, 1, 2, 3, 4, 5]
          .filter(cardIdx => cardSums[cardIdx] < 15 && counts[cardIdx][c] < 3);
        if (candidates.length === 0) {
          ok = false;
          break;
        }
        candidates.sort((a, b) => {
          if (cardSums[a] !== cardSums[b]) return cardSums[a] - cardSums[b];
          return counts[a][c] - counts[b][c];
        });
        const minSum = cardSums[candidates[0]];
        const tied = candidates.filter(idx => cardSums[idx] === minSum);
        const pick = tied[randomInt(tied.length)];
        counts[pick][c]++;
        cardSums[pick]++;
        extra--;
      }
      if (!ok) break;
    }

    if (ok && cardSums.every(s => s === 15)) {
      break;
    }
  }

  const cards = [];
  for (let cardIdx = 0; cardIdx < 6; cardIdx++) {
    const colNumbers = [];
    for (let c = 0; c < 9; c++) {
      const k = counts[cardIdx][c];
      colNumbers.push(pools[c].splice(0, k));
    }
    cards.push(layoutCardFromColumns(colNumbers));
  }
  return cards;
}

/**
 * Genera N cartones (hasta 6 de la misma tira para evitar números duplicados entre ellos).
 */
function generateCards(count = 1) {
  const safeCount = Math.max(1, Math.min(12, Number(count) || 1));
  const result = [];
  while (result.length < safeCount) {
    const strip = generateStrip();
    for (const grid of strip) {
      result.push({
        id: crypto.randomBytes(4).toString('hex'),
        grid
      });
      if (result.length === safeCount) break;
    }
  }
  return result;
}

/**
 * Evalúa si un cartón 3x9 tiene Línea o Bingo respecto a los números extraídos
 * y los números marcados con el dedo por el jugador.
 */
function evaluateCard(grid, drawnSet, markedSet = null) {
  let completedRows = 0;
  let drawnRows = 0;
  let markedRows = 0;
  let totalNums = 0;
  let matchedNums = 0;
  let markedNums = 0;
  let bothNums = 0;
  const completedRowIndices = [];

  for (let r = 0; r < 3; r++) {
    let rowTotal = 0;
    let rowDrawn = 0;
    let rowMarked = 0;
    let rowBoth = 0;
    for (let c = 0; c < 9; c++) {
      const val = grid[r][c];
      if (val !== null) {
        rowTotal++;
        totalNums++;
        const isDrawn = drawnSet.has(val);
        const isMarked = markedSet ? markedSet.has(val) : true;
        if (isDrawn) {
          rowDrawn++;
          matchedNums++;
        }
        if (isMarked) {
          rowMarked++;
          markedNums++;
        }
        if (isDrawn && isMarked) {
          rowBoth++;
          bothNums++;
        }
      }
    }
    if (rowTotal > 0) {
      if (rowDrawn === rowTotal) drawnRows++;
      if (rowMarked === rowTotal) markedRows++;
      if (rowBoth === rowTotal) {
        completedRows++;
        completedRowIndices.push(r);
      }
    }
  }

  return {
    hasLinea: completedRows >= 1,
    hasDrawnLinea: drawnRows >= 1,
    hasMarkedLinea: markedRows >= 1,
    hasBingo: totalNums > 0 && bothNums === totalNums,
    hasDrawnBingo: totalNums > 0 && matchedNums === totalNums,
    hasMarkedBingo: totalNums > 0 && markedNums === totalNums,
    completedRows,
    completedRowIndices,
    matchedNums,
    markedNums,
    bothNums,
    totalNums
  };
}

module.exports = {
  generateStrip,
  generateCards,
  evaluateCard,
  randomInt
};
