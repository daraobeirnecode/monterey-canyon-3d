/** Repeatable 2D gradient-free value noise and fractal helpers for sub-grid relief. */
const P = new Float32Array(65536); { let s = 1234567; for (let i = 0; i < 65536; i++) { s = (s * 16807) % 2147483647; P[i] = s / 2147483647; } }
const at = (x: number, y: number) => P[(Math.imul(x, 374761393) + Math.imul(y, 668265263) >>> 7) & 65535];
export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j;
  f = f * f * f * (f * (f * 6 - 15) + 10); g = g * g * g * (g * (g * 6 - 15) + 10);
  const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
  return (a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g) * 2 - 1;
}
export function fbm(x: number, y: number, oct: number) { let a = 0.5, s = 0; for (let k = 0; k < oct; k++) { s += a * noise(x, y); const t = x * 1.62 - y * 1.21 + 13.1; y = x * 1.21 + y * 1.62 + 7.7; x = t; a *= 0.5; } return s; }
export function ridged(x: number, y: number, oct: number) { let a = 0.5, s = 0, w = 1; for (let k = 0; k < oct; k++) { let n = 1 - Math.abs(noise(x, y)); n *= n; s += a * n * w; w = Math.min(1, n * 1.6); const t = x * 1.62 - y * 1.21 + 3.1; y = x * 1.21 + y * 1.62 + 9.7; x = t; a *= 0.5; } return s; }
export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
