const UNITS = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'];
const TEENS = ['diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve'];
const TWENTIES = ['veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function numeroEnPalabras(n) {
  if (n < 1 || n > 90) return String(n);
  if (n < 10) return capitalize(UNITS[n]);
  if (n < 20) return capitalize(TEENS[n - 10]);
  if (n < 30) return capitalize(TWENTIES[n - 20]);
  const d = Math.floor(n / 10);
  const u = n % 10;
  return capitalize(u === 0 ? TENS[d] : `${TENS[d]} y ${UNITS[u]}`);
}

export function getBallPalette(num) {
  if (num <= 18) return { light: '#ff8a80', mid: '#e53935', dark: '#7f0000' };
  if (num <= 36) return { light: '#ffe082', mid: '#f4b400', dark: '#8d5b00' };
  if (num <= 54) return { light: '#81c784', mid: '#2e7d32', dark: '#0d3b12' };
  if (num <= 72) return { light: '#80d8ff', mid: '#0288d1', dark: '#013a63' };
  return { light: '#ea80fc', mid: '#8e24aa', dark: '#4a0072' };
}
