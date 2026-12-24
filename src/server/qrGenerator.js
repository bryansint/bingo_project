'use strict';

/**
 * Generador estándar de Código QR (Byte mode, Nivel de corrección M, Versiones 1-6)
 * Sin dependencias externas, salida en matriz booleana o SVG nítido.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function polyMul(p, q) {
  const res = new Uint8Array(p.length + q.length - 1);
  for (let i = 0; i < p.length; i++) {
    for (let j = 0; j < q.length; j++) {
      res[i + j] ^= gfMul(p[i], q[j]);
    }
  }
  return res;
}

function rsGeneratorPoly(degree) {
  let g = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    g = polyMul(g, new Uint8Array([1, GF_EXP[i]]));
  }
  return g;
}

function rsComputeEC(dataBytes, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const msg = new Uint8Array(dataBytes.length + ecCount);
  msg.set(dataBytes, 0);
  for (let i = 0; i < dataBytes.length; i++) {
    const factor = msg[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        msg[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return msg.slice(dataBytes.length);
}

const QR_VERSIONS_M = [
  { version: 1, size: 21, totalData: 16, blocks: 1, ecPerBlock: 10, align: [] },
  { version: 2, size: 25, totalData: 28, blocks: 1, ecPerBlock: 16, align: [6, 18] },
  { version: 3, size: 29, totalData: 44, blocks: 1, ecPerBlock: 26, align: [6, 22] },
  { version: 4, size: 33, totalData: 64, blocks: 2, ecPerBlock: 18, align: [6, 26] },
  { version: 5, size: 37, totalData: 86, blocks: 2, ecPerBlock: 24, align: [6, 30] },
  { version: 6, size: 41, totalData: 108, blocks: 4, ecPerBlock: 16, align: [6, 34] }
];

function encodeDataBytes(textBytes) {
  const neededBytes = Math.ceil((12 + textBytes.length * 8) / 8);
  const spec = QR_VERSIONS_M.find(v => v.totalData >= neededBytes);
  if (!spec) {
    throw new Error('Texto demasiado largo para QR v1-v6');
  }

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4);
  pushBits(textBytes.length, 8);
  for (const b of textBytes) pushBits(b, 8);

  const maxBits = spec.totalData * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);

  while (bits.length % 8 !== 0) bits.push(0);

  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    data.push(byte);
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (data.length < spec.totalData) {
    data.push(padBytes[padIdx % 2]);
    padIdx++;
  }

  const blockDataLen = spec.totalData / spec.blocks;
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = new Uint8Array(data.slice(b * blockDataLen, (b + 1) * blockDataLen));
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeEC(slice, spec.ecPerBlock));
  }

  const codewords = [];
  for (let i = 0; i < blockDataLen; i++) {
    for (let b = 0; b < spec.blocks; b++) codewords.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) codewords.push(ecBlocks[b][i]);
  }

  return { spec, codewords };
}

function buildMatrixBase(spec) {
  const n = spec.size;
  const mat = Array.from({ length: n }, () => Int8Array.from({ length: n }, () => -1));
  const isFunc = Array.from({ length: n }, () => Uint8Array.from({ length: n }, () => 0));

  const setFunc = (r, c, val) => {
    if (r < 0 || r >= n || c < 0 || c >= n) return;
    mat[r][c] = val ? 1 : 0;
    isFunc[r][c] = 1;
  };

  const drawFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inSeparator = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        const onOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r, c, !inSeparator && (onOuter || inInner));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  for (let i = 8; i < n - 8; i++) {
    const val = i % 2 === 0 ? 1 : 0;
    if (!isFunc[6][i]) setFunc(6, i, val);
    if (!isFunc[i][6]) setFunc(i, 6, val);
  }

  for (const rCenter of spec.align) {
    for (const cCenter of spec.align) {
      if (isFunc[rCenter][cCenter]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(rCenter + dr, cCenter + dc, dist === 2 || dist === 0);
        }
      }
    }
  }

  setFunc(4 * spec.version + 9, 8, 1);

  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      if (!isFunc[8][i]) setFunc(8, i, 0);
      if (!isFunc[i][8]) setFunc(i, 8, 0);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, n - 1 - i, 0);
    if (i < 7) setFunc(n - 1 - i, 8, 0);
  }

  return { mat, isFunc, n };
}

function placeDataBits(mat, isFunc, n, codewords) {
  const bits = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) bits.push((cw >> i) & 1);
  }

  let bitIdx = 0;
  let upward = true;
  for (let rightCol = n - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (const dc of [0, -1]) {
        const c = rightCol + dc;
        if (!isFunc[r][c]) {
          mat[r][c] = bitIdx < bits.length ? bits[bitIdx++] : 0;
        }
      }
    }
    upward = !upward;
  }
}

function applyMask(baseMat, isFunc, n, maskId) {
  const m = baseMat.map(row => Int8Array.from(row));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (isFunc[r][c]) continue;
      let invert = false;
      switch (maskId) {
        case 0: invert = (r + c) % 2 === 0; break;
        case 1: invert = r % 2 === 0; break;
        case 2: invert = c % 3 === 0; break;
        case 3: invert = (r + c) % 3 === 0; break;
        case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
        case 5: invert = ((r * c) % 2 + (r * c) % 3) === 0; break;
        case 6: invert = (((r * c) % 2 + (r * c) % 3) % 2) === 0; break;
        case 7: invert = (((r + c) % 2 + (r * c) % 3) % 2) === 0; break;
      }
      if (invert) m[r][c] ^= 1;
    }
  }
  return m;
}

function computeFormatBits(maskId) {
  const data = (0b00 << 3) | maskId;
  let rem = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function placeFormatBits(mat, n, maskId) {
  const fmt = computeFormatBits(maskId);
  const bit = idx => (fmt >> idx) & 1;

  const topLeftCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
  ];
  for (let i = 0; i < 15; i++) {
    const [r, c] = topLeftCoords[i];
    mat[r][c] = bit(14 - i);
  }

  for (let i = 0; i < 7; i++) {
    mat[n - 1 - i][8] = bit(14 - i);
  }
  for (let i = 0; i < 8; i++) {
    mat[8][n - 8 + i] = bit(7 - i);
  }
}

function scorePenalty(mat, n) {
  let penalty = 0;

  for (let r = 0; r < n; r++) {
    let run = 1;
    for (let c = 1; c < n; c++) {
      if (mat[r][c] === mat[r][c - 1]) run++;
      else {
        if (run >= 5) penalty += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }
  for (let c = 0; c < n; c++) {
    let run = 1;
    for (let r = 1; r < n; r++) {
      if (mat[r][c] === mat[r - 1][c]) run++;
      else {
        if (run >= 5) penalty += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }

  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = mat[r][c];
      if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  let dark = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) dark += mat[r][c];
  }
  const pct = (dark * 100) / (n * n);
  const prev5 = Math.floor(pct / 5) * 5;
  const next5 = prev5 + 5;
  penalty += Math.min(Math.abs(prev5 - 50), Math.abs(next5 - 50)) * 2;

  return penalty;
}

function generateQRMatrix(text) {
  const textBytes = Buffer.from(String(text), 'utf8');
  const { spec, codewords } = encodeDataBytes(textBytes);
  const { mat, isFunc, n } = buildMatrixBase(spec);
  placeDataBits(mat, isFunc, n, codewords);

  let bestMask = 0;
  let bestScore = Infinity;
  let bestMatrix = null;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyMask(mat, isFunc, n, mask);
    placeFormatBits(candidate, n, mask);
    const score = scorePenalty(candidate, n);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestMatrix = candidate;
    }
  }

  return { size: n, mask: bestMask, matrix: bestMatrix };
}

function generateQRSVG(text, quietZone = 3) {
  const { size, matrix } = generateQRMatrix(text);
  const total = size + quietZone * 2;
  let path = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c] === 1) {
        path += `M${c + quietZone},${r + quietZone}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="Código QR para unirse al bingo">` +
    `<rect width="${total}" height="${total}" fill="#ffffff"/>` +
    `<path d="${path}" fill="#111111"/>` +
    `</svg>`;
}

module.exports = {
  generateQRMatrix,
  generateQRSVG
};
